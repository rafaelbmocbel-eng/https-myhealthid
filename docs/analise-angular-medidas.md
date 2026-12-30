# Análise angular em foto: catálogo de medidas e marcação automática

Aplicações › Análise angular, abas "Postura em foto" e "Análise livre". Este arquivo descreve **cada medida**: em que vistas existe,
quais pontos pede, se o app sugere os pontos sozinho, o que o modelo de pose **realmente** marca, o que a medida
devolve, a cautela de uso e o que a evidência sustenta. Código: `src/lib/angular/medidas.ts` (catálogo),
`pose.ts` (marcação automática), `analise.ts` (resultados e arquivo), `desenho.ts` (como é desenhada),
`src/components/angular/iconesMedida.ts` (ícones). Testes: `src/test/angularMedidasSessao.test.ts`.

> É **apoio à avaliação do profissional**. O app mostra o valor medido, o lado e, na comparação, a variação
> numérica. **Não diagnostica e não dá nota.** A coluna "Referência" do PDF da sessão traz só o ideal geométrico (0°, 90° ou
> 180°, com 3° de tolerância, que é o erro do método) e, onde há fonte publicada e verificada, a faixa do estudo com a
> citação; no resto diz "Sem faixa validada": nenhuma faixa "normal" entra sem fonte verificada (seção 11). Quem interpreta é
> o profissional.

## 1. Princípios que valem para todas as medidas

- **Estimativa.** A pose por foto de celular erra alguns graus (RMSE de 4,95 a 7,81° no plano sagital da corrida
  com OpenPose, PMID 36680411; 15,49° no joelho parado com BlazePose Heavy, PMID 42976294). No andar, também com
  OpenPose, o erro médio absoluto no plano sagital foi de 4,0° no quadril, 5,6° no joelho e 7,4° no tornozelo
  (PMID 33891585, DOI 10.1371/journal.pcbi.1008935), e um modelo de pose 3D comparado ao THEIA3D teve RMSE de 2,10 a 10,98°
  nos ângulos das articulações, com o maior erro nas de baixo, como o tornozelo (PMID 42238785, DOI 10.1109/access.2026.3687207).
  Nenhum dos estudos mediu o modelo *lite* em pessoa parada de perfil. Os PMIDs deste documento são artigos do PubMed.
  O texto de tela diz "estimativa" e "confirmar". Não prometer precisão clínica nem substituir goniômetro.
- **Quais medidas levam "estimativa: confirme" (tela e PDF).** Cotovelo, braço, carregamento, punho e escápula (o erro do
  modelo nesses pontos não foi medido); pelve e quadris de frente e de costas (PMID 33636458 e PMID 30005426); joelho de
  perfil (PMID 42976294); quadril e tornozelo de perfil (tronco × coxa e perna × pé), que usam os mesmos centros articulares
  do modelo e, no tornozelo, o calcanhar e a ponta do pé, sem validação em foto; e a linha dos joelhos, que usa os mesmos
  centros articulares do modelo, sem validação em foto.
  O joelho de frente e de costas (`joelho-d`, `joelho-e`) e a pelve de perfil ficam sem a marca. A lista é
  `ehMedidaParaConfirmar`, em `src/lib/angular/sessao.ts`.
- **Como os pontos foram marcados (nota do prontuário e PDF).** O texto conta, por posição, em quantas medidas o modelo
  sugeriu os pontos, quantas dessas o profissional ajustou à mão e quantas ele marcou só à mão desde o início ("Pontos
  sugeridos por detecção automática (confirmar na foto) em 3 medidas, 1 ajustada à mão; 2 medidas marcadas só à mão.").
  Conta medidas (o que se marca na foto), não números: o fio de prumo vale uma medida. Nunca diz que o profissional
  conferiu os pontos, porque o aplicativo não verifica isso.
- **O modelo marca centros articulares, não pontos ósseos.** Onde a clínica usa acrômio, epicôndilo, maléolo,
  trocânter, crista ilíaca, tragus, C7 ou escápula, o modelo dá o centro da articulação (ou a orelha). Por isso toda
  sugestão é só ponto de partida: o profissional confere e arrasta. (Premissa do repositório; o erro do modelo
  *lite* nesses pontos não foi medido.)
- **O número fica no ponto.** O número de cada ângulo é posto logo depois do arco, perto do vértice, e nunca sobre as retas que saem
  dele (`posicaoDoRotuloDoAngulo`, em `desenho.ts`). O afastamento vem do marcador e do arco, não do tamanho da foto, então o número
  acompanha o ponto em qualquer zoom. Ângulo aberto: dentro dele, na bissetriz. Ângulo estreito (menos de 28°) ou de quase 180°: do
  outro lado do vértice ou ao lado das retas, onde houver lugar. Quando dois números de medidas diferentes se batem,
  `separarRotulos` afasta o segundo o mínimo (passos de 12% da largura ou 20% da altura primeiro).
- **Só medida e lado.** Texto neutro, sem "normal", "alterado", "melhora" ou "piora". Pequenas assimetrias são
  frequentes em adultos jovens (PMID 21807260) e não devem ser tratadas como alteração por si só. Dentro de 3° do ideal o
  texto diz "alinhado" e o número continua (seção 11).
- **Para comparar avaliações:** mesma distância e altura da câmera, mesma roupa, mesma posição e, de preferência, o
  mesmo avaliador (a concordância entre avaliadores é menor que a do mesmo avaliador, PMID 29281461).
- **Referência só com fonte.** O ângulo de carregamento de 11,5° de um estudo vem de 16 quadros de tenistas de elite
  (PMID 38226669) e não é referência populacional: continua **sem** faixa. O que a coluna Referência traz, e o que não traz,
  está na seção 11.

## 2. Como a marcação automática funciona

### Arquitetura

Cada `Medida` pode ter:

| Campo | Para que serve |
|---|---|
| `sugerir(lm, { w, h, vista, lado, silhueta })` | Devolve `{ pontos, origem?, pelaSilhueta? }` (os primeiros pontos da medida; o resto é à mão), `{ motivo }` se faltou algum ponto confiável, ou `null` se a medida não se aplica (ex.: o braço do lado de trás da câmera num perfil). `silhueta` é o contorno do corpo na foto (ver "Contorno do corpo"), ou `null`. |
| `origemSugestao` | Texto curto do que o modelo marca ("centro do ombro (modelo)"), mostrado junto da sugestão. |
| `semAuto` + `motivoSemAuto` | A medida só se marca à mão, de propósito, e por quê. |
| `provisoria` | A sugestão é só um ponto de partida estimado (hoje, a `pelve`): a medida não tem resultado até o profissional levar **cada** ponto ao lugar (ver "Medidas provisórias"). |

Toda medida de postura tem `sugerir` **ou** `semAuto` (há teste que trava isso). O fio de prumo é a exceção: tem
função própria (`pontosDoPrumo`).

```ts
sugerirPontos(lm, vista, w, h, lado?, opcoes?: { inverterDE?: boolean; silhueta?: Silhueta | null; semProvisorias?: boolean }): {
  sugeridos: Record<string, Ponto[]>;                 // por id da medida, na ordem de marcação
  descartados: { medidaId: string; motivo: string }[]; // "não achei o cotovelo direito"
  avisos: string[];                                    // "confira o lado", "o modelo pode ter trocado direito e esquerdo"
  origens: Record<string, string>;                     // de onde veio cada sugestão
  pelaSilhueta: string[];                              // medidas cujos pontos vieram do contorno do corpo (margem do ombro)
  ladoUsado?: 'D' | 'E';                               // só no perfil
}
pontosAutomaticos(lm, vista, w, h, lado?)  // só o dicionário `sugeridos` (compatível com o uso antigo)
pontosDoPrumo(lm, vista, w, h, lado?)      // { medidaId, pontos, olhaPara?, avisos } ou null
```

`sugerirPontos` percorre `medidasDaVista(vista)` na ordem do array `MEDIDAS`. Medida sem ponto confiável vai para
`descartados` com o motivo, em vez de sumir em silêncio. Os motivos vêm no formato "não achei o cotovelo direito",
"não achei o joelho direito e o tornozelo direito", "não achei as orelhas nem os olhos".

### Pontos do modelo que o app usa (33 pontos do MediaPipe; direito e esquerdo são os do paciente)

| Parte | Direito / esquerdo | Usada em |
|---|---|---|
| Nariz | 0 | só para saber para onde o paciente olha (aviso do perfil e fio de prumo) |
| Olhos | 5 / 2 | cabeça, quando a orelha não aparece |
| Orelhas | 8 / 7 | cabeça, ângulo craniovertebral (no lugar do tragus), fio de prumo |
| Ombros | 12 / 11 | ombros, braço, cotovelo, tronco, quadril de perfil |
| Cotovelos | 14 / 13 | cotovelos, braço, cotovelo de perfil |
| Punhos | 16 / 15 | cotovelo de perfil |
| Quadris | 24 / 23 | quadris, tronco, joelho, quadril de perfil |
| Joelhos | 26 / 25 | joelho, quadril de perfil, linha dos joelhos, perna, tornozelo de perfil |
| Tornozelos | 28 / 27 | joelho, linha dos tornozelos, perna, tornozelo de perfil, apoio do fio de prumo |
| Calcanhares | 30 / 29 | tornozelo de perfil |
| Pontas dos pés | 32 / 31 | tornozelo de perfil |

**Não usados:** mãos (17 a 22) e boca. As mãos não dão o eixo da mão (só mínimo, indicador e polegar), por isso
`punho-d/e` é à mão. O calcanhar e a ponta do pé entram só no `tornozelo-perfil`; o retropé (de costas) continua à mão: tem
4 pontos e o calcanhar do modelo seria só o de baixo do calcâneo, o que não vale mudar a ordem dos pontos.

### Contorno do corpo (silhueta): margem superior do ombro e curvas das costas

O modelo marca o **centro** da articulação do ombro, que fica abaixo da margem superior que a clínica mede. Para o ponto de
partida ficar mais perto da margem, o Automático da Postura em foto também pede ao modelo a **máscara de segmentação** (o que é
corpo e o que é fundo), em `detectarPoseComSilhueta` (`detector.ts`). Quem só quer os pontos (comparador, câmera) continua com
`detectarPose`, sem a máscara, que custa tempo. As detecções de foto entram numa fila, porque ligar e desligar a máscara do mesmo
modelo não pode cruzar com outra detecção.

- **Fica só na memória da tela.** A máscara é reduzida para no máximo 640 px (`silhueta.ts`), guardada no item da posição
  (`ItemPosicao.silhueta`) para "sugerir de novo" sem detectar outra vez, e some quando a foto é trocada. Nunca é gravada, enviada
  nem entra no JSON da análise. Se a máscara não vier (navegador, falha ao ler), a marcação cai no que sempre fez: centro do ombro.
- **Como o ponto é achado** (`ombrosPelaMargem`, em `medidas.ts`): na coluna do ponto do ombro do modelo (a mesma posição na
  horizontal), sobe até a borda de cima do corpo (se o ponto do modelo caiu um pouco acima do corpo, desce até entrar nele). O
  ponto vai para essa borda, com precisão menor que o ponto da máscara (a meio-tom da borda dá a fração).
- **Quando o contorno não vale** (volta ao centro do ombro, **nos dois lados juntos**, nunca um de cada jeito): a borda fica mais de
  0,40 da distância entre os ombros acima do ponto do modelo (cabeça, braço levantado) ou mais de 0,25 abaixo; o corpo vai até o topo da
  foto na coluna; as bordas dos dois lados diferem em mais de 0,15 da distância entre os ombros; a silhueta tem outra proporção que a
  foto. Os limites vieram de quatro fotos reais de uma criança (a borda ficou de 0,11 a 0,20 da distância entre os ombros acima do ponto
  do modelo): são heurísticas, não valores clínicos.
- **Onde vale:** `ombros`, de frente e de costas. A origem mostrada diz "margem superior do ombro pelo
  contorno do corpo na foto (estimativa)". O resultado fica com "(estimativa: confira os pontos)" na tela até o profissional mover um
  ponto; a nota do prontuário diz que os pontos dos ombros ficaram onde o contorno indicou, sem ajuste à mão.
- **Aviso por medida inteira.** Mexer num dos dois ombros já tira o aviso da linha dos ombros, mesmo que o outro não tenha sido
  conferido. Ajustar um lóbulo da orelha não mexe nela: a inclinação da cabeça usa só os lóbulos.
- **Não é medida óssea.** A borda de cima do corpo na foto é a pele e a roupa sobre o ombro, não o acrômio. O profissional confere e
  arrasta cada ponto com a lupa, como antes.

#### Curvas da coluna (perfil): cinco pontos pelo contorno das costas

No perfil, o Automático também parte do contorno das costas para marcar os cinco pontos de `curvas-coluna` (C7, ápice da cifose,
T12/L1, ápice da lordose e S1). O modelo não marca a coluna e o contorno da pele não mostra as vértebras: é uma **estimativa de
superfície**, um ponto de partida para o profissional arrastar e conferir com a lupa (`colunaPeloContorno.ts`; a leitura da borda por
linha é `bordaDoCorpoPorLinha`, em `silhueta.ts`). `cifose` e `lordose` de 4 pontos continuam só à mão.

- **Que borda se lê.** A das costas: do lado da imagem oposto ao de onde o paciente olha. O sentido do olhar vem do nariz em relação
  à orelha do lado da foto (ou da outra, se essa não aparecer), com folga de 2% da largura; sem isso, do lado do perfil (o direito
  olha para a direita). A primeira coluna de corpo, lida de fora para dentro, só vale se o corpo continuar por um trecho mínimo
  (1,2% da largura da máscara, no mínimo 2 pontos): um respingo da máscara não é a borda.
- **Alturas** (frações do comprimento do tronco, do centro do ombro ao centro do quadril do modelo, para valerem em qualquer tamanho de
  foto). O contorno é lido de 0,25 acima do ombro até 0,30 abaixo do quadril e suavizado (desvio de 0,6% da altura da foto, para
  apagar os degraus da máscara). C7 fica 0,08 acima do ombro. O ápice da cifose é o ponto mais para trás entre 0,04 e 0,65 abaixo do
  ombro. O ápice da lordose é o ponto mais para a frente depois dele (0,15 de folga no mínimo) até 0,10 abaixo do quadril. T12/L1 é
  onde o contorno mais muda de rumo entre os dois ápices, e S1 onde mais muda de rumo entre o ápice da lordose e o ponto mais para
  trás do bumbum (procurado até 0,30 abaixo do quadril). O ângulo de cada curva é o de sempre: quanto a linha dobra no ápice.
- **Quando não marca** (a medida vai para "Não marquei:", com o motivo, e fica à mão): sem silhueta, ou com proporção diferente da
  foto; tronco menor que 8% da altura da foto; ombro e quadril com mais de 0,5 do tronco de diferença na horizontal; faixa lida
  fora da foto; contorno incompleto (buraco de mais de 2 linhas, ou corpo encostado na lateral da foto); degrau de mais de 0,06 do
  tronco entre duas linhas seguidas (braço, mão ou cabelo fora do corpo); sem a curva do sacro depois da lombar; pontos que não
  saem em ordem. Buracos de até 2 linhas são preenchidos.
- **Aviso na tela e na nota.** Como nos ombros: o resultado leva "(estimativa: confira os pontos)" até o profissional mover um
  ponto da medida (vale pela medida inteira), e a nota diz que os pontos da coluna ficaram onde o contorno das costas indicou as
  curvas (estimativa de superfície), sem ajuste à mão. A origem mostrada diz "contorno das costas na foto (estimativa de
  superfície); confira os 5 pontos e arraste o que estiver fora do lugar".
- **Quanto confiar.** As frações vieram de **duas fotos de perfil de uma criança** (com as pernas cortadas) e não foram comparadas com
  radiografia. Com o ombro e o quadril do modelo deslocados de propósito, o ápice, T12/L1, S1 e o ângulo da lordose não saíram do
  lugar (seguem o contorno), mas o C7 anda com o ombro do modelo: um erro de 2% da altura da foto no ombro muda a cifose em cerca de
  2° e um de 4%, em 3 a 5°. Costas retas dão um ápice impreciso (ou nenhum ponto); roupa folgada, cabelo comprido e braço atrás das
  costas pioram ou bloqueiam o contorno. Não é o ângulo de Cobb.

### Medidas provisórias (a pelve)

O modelo não marca a crista ilíaca. Para o profissional não partir do zero, a `pelve` recebe dois pontos de partida **estimados pelas
proporções do corpo** (`cristasEstimadas`): a partir do centro de cada quadril do modelo, 1,45 vez mais para fora (a partir do centro
da pelve) e 0,2 do comprimento do tronco (centro dos ombros ao centro dos quadris) acima. A reta das duas cristas fica paralela à dos
quadris. As duas proporções são **palpites de partida, sem validação**: servem só para a alça cair perto da crista.

Como a estimativa não é medida, a medida é `provisoria`, e valem estas regras:

- **Sem número até conferir.** Cada ponto só conta como conferido quando o profissional o **arrasta** (ou marca à mão, depois de
  limpar). Só tocar não conta. Enquanto algum ponto não foi conferido, a pelve não tem resultado: não aparece na lista, na nota, nos
  PDFs, na imagem baixada, na arte, no JSON nem no comparador (`provisorias` em `AnaliseFoto`; `calcularResultados` pula a medida).
- **Na tela**, a pelve provisória aparece como reta tracejada com a etiqueta "Pelve: arraste até a crista", alças ocas nos pontos
  ainda não conferidos, bolinha âmbar na ferramenta e, no cartão de resultado, "falta conferir os 2 pontos". Imagens, PDFs e arte não
  levam essa reta.
- **Conferência por ponto** (`ItemPosicao.conferidos`, só para medida sugerida): arrastar ou marcar o ponto o registra; "desfazer"
  tira o último ponto e a conferência dele; "limpar" apaga as conferências da medida; sugerir de novo volta à estimativa e zera a
  conferência. Pelve marcada só à mão, sem sugestão, nunca é provisória.
- **Nota do prontuário:** depois de conferida, a frase do método diz que o modelo não marca a crista ilíaca, que os pontos partiram de
  uma estimativa pelas proporções do corpo e que a posição final é a marcada à mão pelo profissional.
- **Comparador lado a lado** (`ComparadorFotos`) pede a sugestão com `semProvisorias`: ele mostra o número na hora, sem passo de
  conferência, então não recebe a pelve estimada.

### Regras

- Um ponto com visibilidade **abaixo de 0,5** não é usado (com 0,5 exato é usado); sem visibilidade informada vale
  como visível.
- A sugestão pode ser **parcial**: os rótulos dos pontos da medida começam pelos pontos sugeríveis. Exemplo: no
  ângulo craniovertebral o tragus (orelha) vem primeiro e o C7 fica à mão; a medida só calcula depois do C7.
- `cabeca` usa as orelhas e, se alguma não aparecer, os dois olhos (nunca mistura orelha de um lado com olho do
  outro). O ângulo craniovertebral **não** usa o olho: ele não substitui o tragus.
- **Sanidade de direito e esquerdo** (frente e costas): de frente o ombro direito do paciente fica à ESQUERDA do
  ombro esquerdo na imagem; de costas, o contrário. Sem ombros, vale o quadril. Se não bater (e os pontos estiverem a
  pelo menos 2% da largura um do outro), vem o aviso "O modelo pode ter trocado direito e esquerdo..." e a opção
  `inverterDE: true` (usa `trocarDireitaEsquerda`) refaz a sugestão com os lados trocados. Não há teste com foto real
  de costas: a troca nas costas é risco **não confirmado**.

### Onde a avaliação por foto fica guardada (exames do paciente)

Pedido do Rafael em 16/12/2026: guardar a avaliação nos exames do cliente, como a dinamometria.

- **Entrada com o paciente primeiro.** Em Aplicações, o azulejo "Análise angular" pede o paciente antes de abrir (busca, ou "Cadastrar
  novo cliente"), como a dinamometria. A saída "Medir sem paciente" abre a ferramenta solta: medir, ver o resultado e baixar o PDF
  continuam funcionando sem paciente, só que nada fica guardado. Dentro da tela, a barra do paciente diz onde fica guardado.
- **O que é gravado ao "Salvar esta posição"** (só com paciente): a nota `analise_angular` de sempre (medidas, método, sessão; nenhum
  ponto) **e** a foto com as marcações, em JPEG de 900 px de largura, na pasta privada `exames-clientes`, no caminho
  `{paciente}/postural/{sessão}/{posição}.jpg` (o mesmo do laudo; salvar de novo substitui a foto). O caminho vai para
  `dados_extras.foto` da nota (campo opcional, esquema continua 2). A foto sobe antes da nota; se não subir, a posição é salva
  sem `foto` e a tela avisa para salvar de novo. A análise livre não guarda foto.
- **Onde aparece.** No perfil do paciente, no bloco de exames presenciais, o cartão "Avaliação postural (biofotogrametria)" lista cada
  avaliação (a sessão, da mais recente para a mais antiga): posições salvas com a foto marcada e as medidas, mais o laudo por região
  da mesma sessão (em revisão ou liberado). "Nova avaliação" abre a análise já ligada ao paciente. Fica separado da lista de exames
  presenciais (`exames_presenciais`) de propósito: a biofotogrametria **não alimenta** a avaliação nem os planos por IA; o que importar
  o profissional leva, achado por achado, para a avaliação presencial.
- **O que o cliente vê.** Igual a antes: só o laudo que o profissional liberou, com as fotos das posições liberadas. O cliente não lê as
  notas de análise nem as fotos de posições sem achado liberado. A permissão da pasta continua a do laudo (equipe do paciente lê e
  escreve; o cliente só lê uma sessão de laudo liberado).
- **Aviso de privacidade.** A foto do corpo agora fica guardada (antes só o laudo salvo levava a foto). Antes de a Política de Privacidade
  citar isso, o Rafael precisa dar o OK do texto (regra do repositório: nada de texto jurídico sem o OK dele).
- **Dois PDFs na tela de cada posição.** "PDF desta posição" gera o relatório da vista que está na tela. Ao lado dele, "PDF da sessão
  (4 posições)" (pedido do Rafael em 25/12/2026, porque o PDF de todas as posições só aparecia no fim da aba Medidas do resumo) é um
  atalho para o mesmo `gerarPdfDaSessao` do botão "Gerar PDF da sessão" do resumo: mesmos dados e, se a caixinha "Incluir a comparação…"
  estiver marcada (desligada de início, ver a seção 11), a mesma comparação com a avaliação anterior e os mesmos avisos. Leva as posições
  que já têm medidas (as vazias ficam de fora, mesmo com o "4" no nome) e fica desligado se
  nenhuma tem; já uma posição vazia na tela não o desliga. A caixinha "Incluir a foto com as marcações" da tela é a mesma "Incluir as
  fotos" do resumo (um estado só na página). Só aparece onde a posição já tem foto, como "PDF desta posição". O laudo por região
  continua na aba "Laudo por região" do resumo. `useRelatoriosDaSessao` devolve `gerandoDaSessao` para só o botão tocado mostrar o
  círculo girando; os dois ficam desligados enquanto um PDF é gerado.

## 3. Perfil: lado, para onde o paciente olha e avisos

- `ContextoMedida.lado`, `AnaliseFoto.lado` e `AnaliseFotoJson.lado` (`'D' | 'E'`) existem **só no perfil**. É o
  lado do paciente **voltado para a câmera**: no perfil direito vê-se o lado direito.
- **Perfil sem lado** (nota antiga) é "lado não informado": mede como antes, usa o lado mais visível para sugerir (com
  aviso "Lado do perfil não informado: usei o lado ... Confira.") e nunca é tratado como D nem como E.
- **Para onde o paciente olha (padrão pelo lado) — suposição geométrica a validar com foto real:** o paciente de
  frente para o norte; a câmera no leste (lado direito dele) olha para o oeste; quem olha para o oeste tem o norte à
  sua direita. Logo, **perfil D: o paciente aparece olhando para a DIREITA da imagem; perfil E: para a ESQUERDA.**
  `olhaParaDoLado(lado)` e `opcoesPadraoDoLado(lado)` carregam essa regra num lugar só. O profissional pode corrigir em
  "para onde o paciente olha" e a escolha dele vale sempre (`olhaParaDoContexto`: o `olhaPara` do contexto manda; sem
  ele, decorre do lado).
- **Avisos "Confira o lado"** (o lado informado sempre vale, o app só avisa): (1) se a soma da visibilidade de ombro,
  quadril, joelho e tornozelo do outro lado for **pelo menos 1,0 maior** (quatro pontos); (2) se o nariz apontar para
  o lado oposto ao esperado para esse perfil (com pelo menos 2% da largura de diferença em relação à orelha).
- `nomeArquivoImagem(vista, data, extensao, lado)` inclui o lado no perfil: `analise-angular-perfil-direito-AAAA-MM-DD.png`.
- O sentido das medidas de perfil (flexão, à frente, atrás) depende desse "para onde olha". Sem lado e sem
  `olhaPara`, a medida mede e **não diz** o sentido.

## 4. Vocabulário fixo de "sentido"

O comparador (`comparar.ts`) pareia as avaliações por estas palavras: se o sentido mudou de uma avaliação para a
outra, a variação numérica não é calculada ("lado trocado"). **Nunca troque por sinônimo nem mude a grafia.**
Estão em `SENTIDO` (`medidas.ts`) e há teste que trava a lista.

| Palavra | Onde aparece | Regra |
|---|---|---|
| `valgo` / `varo` | retropé, joelho de frente e de costas, ângulo de carregamento do cotovelo | Joelho: valgo = joelho para dentro da linha quadril–tornozelo (a perna desvia para fora do prolongamento da coxa). Cotovelo: valgo = antebraço desviado para fora do prolongamento do braço. Retropé: valgo = parte de baixo do calcanhar para fora da reta da perna. Varo é o oposto. |
| `flexão` / `hiperextensão` | joelho de perfil, cotovelo de perfil | Joelho: à frente da linha quadril–tornozelo (olhando para a direita, à direita da linha) = flexão. Cotovelo: o antebraço desvia para a frente do prolongamento do braço = flexão. |
| `flexão` / `extensão` | quadril de perfil (`quadril-perfil`) | Coxa à frente do prolongamento do tronco (olhando para a direita, à direita) = flexão; atrás = extensão. O tronco inclinado sobre a coxa na vertical também é flexão: o ângulo é medido no quadril. |
| `dorsiflexão` / `flexão plantar` | tornozelo de perfil (`tornozelo-perfil`) | Ângulo entre a perna (tornozelo→joelho) e o pé (calcanhar→ponta) menor que 90° = dorsiflexão; maior = flexão plantar. Não depende de para onde o paciente olha. Com a ponta do pé do lado contrário ao do olhar, não diz a palavra. |
| `afastado do tronco` / `junto do tronco` | alinhamento do braço (frente e costas) | cotovelo para fora ou para dentro do ombro na imagem, pelo lado do paciente. |
| `cotovelo à frente` / `cotovelo atrás` | alinhamento do braço (perfil) | cotovelo à frente ou atrás do ombro, conforme para onde o paciente olha. |
| `joelho à frente` / `joelho atrás` | perna contra a vertical (perfil) | joelho à frente ou atrás do tornozelo. |
| `cabeça à frente do ombro` / `cabeça atrás do ombro` | anteriorização da cabeça (perfil) | orelha à frente ou atrás do ombro, conforme para onde o paciente olha. |
| `mão para fora` / `mão para dentro` | alinhamento antebraço-mão | mão desviada para fora ou para dentro do prolongamento do antebraço. |

Como o lado do corpo aparece na imagem (`ladoLateralNaImagem`): **de frente** o lado direito do paciente fica à
esquerda da imagem; **de costas**, à direita. O "para fora" de cada membro sai daí. O desvio de um segmento
(`ladoDoDesvio`, produto vetorial) só diz o lado quando o segmento de cima está a **menos de 45° da vertical**; com o
braço ou o antebraço deitado na foto, "esquerda" e "direita" da imagem deixam de querer dizer "fora" e "dentro" e o
app mede sem dizer o lado.

Os **desníveis** (ombros, cotovelos, quadris, joelhos, tornozelos, escápulas, cabeça) não usam `sentido`: o lado vem
no texto ("lado direito mais alto"), que o comparador lê. O **valor gravado** de `joelho-d/e` continua sendo o ângulo
interno (180° = reta), para as notas antigas continuarem comparáveis. O mesmo vale para o `joelho` de perfil, que agora também
escreve a palavra na foto (ver "Quadril, joelho e tornozelo de perfil").

## 5. Catálogo

A ordem de exibição é a ordem do array `MEDIDAS`, que já sai ordenado **da cabeça aos pés** por `regioes.ts` (seção 11); a tabela
abaixo ainda está agrupada por assunto. "Auto" = o app sugere os pontos; "À mão" = só se marca à mão.
Cada resultado tem nome reconhecido por `nomeDoResultado` e ícone em `ICONE_MEDIDA`.

### Ombros e membros superiores

| id | Nome | Vistas | Pontos (ordem) | Sugestão | O que o modelo marca | Devolve |
|---|---|---|---|---|---|---|
| `ombros` | Desnível dos ombros | frente, costas | margem superior do ombro D, E | Auto (11/12 + contorno do corpo) | a borda de cima do corpo na foto, na vertical do ombro do modelo (estimativa); sem contorno, o centro do ombro | ângulo com a horizontal e lado mais alto; **`ombros-cm`** (extra, em cm, só com escala) |
| `cotovelos` | Desnível dos cotovelos | frente, costas | cotovelo D, cotovelo E | Auto (13/14) | centro do cotovelo, não o epicôndilo | ângulo com a horizontal e lado mais alto |
| `braco-d`, `braco-e` | Alinhamento do braço direito / esquerdo | frente, costas, perfil | ombro, cotovelo | Auto (11/13 ou 12/14). No perfil, só o braço do lado da câmera; o outro fica atrás do corpo e não é sugerido nem listado em `descartados` | centro do ombro e do cotovelo | ângulo ombro→cotovelo com a vertical para baixo (0° para baixo, 90° horizontal, 180° para cima) + `afastado/junto do tronco` (frente, costas) ou `cotovelo à frente/atrás` (perfil) |
| `cotovelo-perfil` | Flexão/extensão do cotovelo | perfil | ombro, cotovelo, punho | Auto (11/13/15 ou 12/14/16, do lado do perfil) | centro do ombro, do cotovelo e do punho | desvio do antebraço em relação ao prolongamento do braço (0° = braço estendido) + `flexão` ou `hiperextensão` |
| `carregamento-d`, `carregamento-e` | Ângulo de carregamento do cotovelo (estimativa por foto) | frente | ombro, cotovelo (meio entre os epicôndilos), punho (meio entre as estiloides) | **À mão, de propósito** (o desvio é pequeno e o erro do modelo nesse ponto não foi medido) | — | desvio do antebraço em relação ao prolongamento do braço + `valgo`/`varo`, e "Confirmar com goniômetro" no texto |
| `punho-d`, `punho-e` | Alinhamento antebraço-mão | frente, costas | cotovelo, punho, eixo da mão (cabeça do 3º metacarpo) | À mão (o modelo não marca o eixo da mão) | — | ângulo entre o prolongamento do antebraço e o eixo da mão + `mão para fora/dentro` |
| `escapulas` | Desnível dos ângulos inferiores das escápulas | costas | ângulo inferior D, E | À mão (o modelo não marca a escápula) | — | ângulo com a horizontal e lado mais alto |

Cautelas desta região:

- **Braço:** vale para a posição parada, com o braço relaxado. No plano da imagem, o ângulo do cotovelo por
  BlazePose teve erro médio de 2,18° na faixa de 0 a 62°, em tarefa sentada e offline (PMID 42655364): é o suporte
  mais próximo, e não cobre ângulos maiores. A altura do ombro numa vista frontal única foi o sinal mais fraco do
  mesmo estudo: conferir os pontos dos ombros.
- **Carregamento:** a definição diz "estimativa por foto, com o cotovelo estendido e a palma para a frente: confirmar
  com goniômetro". A evidência é um único estudo em quadros de vídeo (16 quadros, tenistas de elite, ICC 0,703,
  PMID 38226669), sem validação contra goniômetro e **sem estudo por foto de celular**. Não há sugestão automática
  ligada, nem valor de referência.
- **Punho:** com a palma para a frente, o desvio é radial (fora) ou ulnar (dentro); com a palma voltada para a coxa, a
  foto de frente mostra flexão ou extensão do punho e **o app não sabe a rotação do antebraço**. Marcar de preferência
  com adesivo na pele.
- **Escápulas:** marcar por palpação, de preferência com marcador na pele. A posição parada não mostra o comportamento
  da escápula no movimento. Não há validação de escápula por foto de celular, e rotação e posição da escápula não
  devem ser prometidas.
- **Cotovelo de perfil:** é estimativa no plano da foto; o sentido depende de "para onde o paciente olha".

### Cabeça, coluna e tronco

| id | Nome | Vistas | Pontos (ordem) | Sugestão | O que o modelo marca | Devolve |
|---|---|---|---|---|---|---|
| `cabeca` | Inclinação da cabeça | frente, costas | orelha (ou olho) D, E | Auto (orelhas 7/8; olhos 2/5 se a orelha não aparecer) | orelha, não o tragus; olho como alternativa | ângulo com a horizontal e lado mais alto |
| `tronco` | Alinhamento do tronco | frente, costas | C7, ponto médio entre os pés ou da pelve | Auto, com troca: ponto médio dos ombros no lugar do C7 e ponto médio dos quadris | não marca o C7 | desvio da vertical e lado do pescoço (esquerda ou direita da imagem) |
| `prumo-frente` | Fio de prumo (frente e costas) | frente, costas | apoio, cabeça, C7, pelve | por `pontosDoPrumo` (tornozelos, orelhas, ombros, quadris) | centros articulares | desvio de cada ponto até o fio (graus, cm ou % da altura) |
| `cva` | Ângulo craniovertebral | perfil | **tragus**, C7 (ordem trocada: o tragus vem primeiro) | Auto: o tragus pela orelha (7/8) do lado do perfil e o C7 pelo contorno das costas (o primeiro dos cinco pontos de `colunaPeloContorno`, `sugerirCva`), como **estimativa a conferir**; sem contorno, só o tragus e o C7 é à mão. Arrastar o C7 move junto o primeiro ponto de `curvas-coluna` (mesma posição) | orelha no lugar do tragus; C7 pela silhueta, não pelo osso | ângulo da reta C7–tragus com a horizontal |
| `protracao-ombro` | Protração do ombro (C7–acrômio) | perfil | C7, acrômio | À mão (pontos ósseos) | — | ângulo da reta C7–acrômio com a horizontal |
| `tronco-perfil` | Inclinação do tronco | perfil | ombro, quadril | Auto (lado do perfil) | centro do ombro e do quadril, não o acrômio nem o trocânter | desvio da vertical |
| `cabeca-anterior` | Anteriorização da cabeça (orelha × ombro) | perfil | tragus (orelha), ombro (acrômio) | Auto (centro da orelha e do ombro do lado do perfil; o profissional arrasta até o tragus e o acrômio) | centro da orelha e do ombro, não o tragus nem o acrômio | ângulo da reta ombro–orelha com a vertical + `cabeça à frente/atrás do ombro` (só com o ângulo a partir do limite de sentido); mais `-cm`, a distância horizontal orelha–ombro, só com a escala marcada |
| `curvas-coluna` | Curvas da coluna: cifose e lordose (estimativa de superfície, não é Cobb) | perfil | 5 pontos sobre a pele: C7, ápice da cifose, T12/L1, ápice da lordose, S1 | Auto (pelo contorno das costas; o modelo não marca a coluna) | o contorno das costas na foto, não a coluna: estimativa de superfície, a conferir (ver a seção do contorno do corpo); sem silhueta ou sem curvas claras, à mão | cifose: ângulo de dobra no ápice marcado (entre a reta que chega e a que sai; 0° é reta); mais `-lordose`, o mesmo no ápice lombar |
| `cifose` | Cifose torácica (estimativa de superfície, não é Cobb) | perfil | 4 pontos: 2 por reta, nas pontas da curva torácica | À mão (o modelo não marca a coluna) | — | ângulo agudo entre as duas retas (0 a 90°) |
| `lordose` | Lordose lombar (estimativa de superfície, não é Cobb) | perfil | 4 pontos: 2 por reta, nas pontas da curva lombar | À mão | — | ângulo agudo entre as duas retas (0 a 90°) |
| `pelve-perfil` | Inclinação pélvica (perfil) | perfil | EIPS, EIAS | À mão (o modelo não marca EIAS nem EIPS) | — | ângulo com a horizontal, `anterior` ou `posterior` |
| `prumo-perfil` | Fio de prumo (perfil) | perfil | apoio, orelha, ombro, quadril, joelho | por `pontosDoPrumo` (lado informado) | centros articulares | desvio de cada ponto, positivo à frente do fio |

**Cabeça em relação aos ombros (retirada em 27/12/2026).** A medida `cabeca-ombros` (reta dos lóbulos contra a reta dos ombros, mais os
dois ângulos, para fora, entre a linha da cabeça e cada ombro, `-angulo-dir` e `-angulo-esq`) saiu da análise da foto, do laudo e do PDF
da sessão a pedido do Rafael. Eram o mesmo número escrito de três jeitos (os dois ângulos são 90° menos e 90° mais o primeiro e somam
180°), feito com os mesmos quatro pontos que já dão a inclinação da cabeça e a linha dos ombros; com os ombros nivelados repetia a
inclinação da cabeça. Também não há faixa validada para ele, e a referência "cabeça centrada e paralela aos ombros" prometia mais do
que o ângulo mede: ele não muda quando a cabeça desliza para o lado. A região da cabeça segue com a inclinação da cabeça, a cabeça à
frente do ombro e o ângulo craniovertebral; a linha dos ombros é a de `ombros`. O desenho anterior, o triângulo do pescoço, tinha saído
em 16/12/2026. Como as avaliações antigas continuam abrindo: ver §8.

**Anteriorização da cabeça e curvas da coluna (perfil).** A anteriorização usa só a orelha e o ombro, que o modelo marca; ela mede
o quanto a reta ombro–orelha se afasta da vertical, com o lado dito pela palavra de `SENTIDO` e, com escala, a distância em cm
(o rótulo na foto fica "10,3 cm · 19,8°"). Não entra no laudo postural: o laudo só tem texto para o que já tinha (CVA, cifose,
lordose). Nas **curvas da coluna** o MediaPipe não tem pontos da coluna: o Automático só parte do contorno das costas (seção do
contorno do corpo) e, sem ele, o profissional marca cinco pontos na pele (de preferência com marcadores). Com os cinco pontos, o
app desenha a linha quebrada, prolonga a reta que chega a cada ápice (tracejada) e escreve o ângulo de dobra ali. Se o ápice marcado cair do lado contrário ao da curva esperada (cifose para trás,
lordose para a frente, conforme para onde o paciente olha), o texto avisa para conferir o ponto. Com a cifose e a lordose desta
medida, o laudo reaproveita o texto de `cifose` e `lordose` (`chaveDoCatalogo`). Os dois valores continuam sendo estimativa de
superfície, não o Cobb da radiografia.

Cautelas: **cifose e lordose** dizem "estimativa de superfície, não é Cobb" no nome, na definição e no texto do
resultado; o Cobb de referência é o da radiografia; usar marcadores na pele. A inclinação lateral do tronco e da
cabeça foi bem detectada pelo BlazePose frontal (PMID 42655364), e a posição lateral do tronco em vídeo 2D teve
confiabilidade excelente (PMID 30005426); protração do ombro e inclinação do tronco têm os maiores erros padrão em
foto (PMID 22265387) e o ângulo do ombro no perfil teve ICC de 0,78 no mesmo avaliador (PMID 25467608).

### Pelve e quadril

| id | Nome | Vistas | Pontos | Sugestão | O que o modelo marca | Devolve |
|---|---|---|---|---|---|---|
| `pelve` | Desnível da pelve | frente, costas | crista ilíaca D, E (ponto mais alto) | Auto **provisório**: dois pontos de partida estimados pelas proporções do corpo; sem número até o profissional arrastar cada um | não marca a crista ilíaca | ângulo com a horizontal e lado mais alto; **`pelve-cm`** (extra, em cm, só com escala) |
| `quadris` | Linha dos quadris (sugerida pelo modelo) | frente, costas | quadril D, E (centro da articulação) | Auto (23/24) | centro do quadril, não a crista nem o trocânter | ângulo com a horizontal e lado mais alto |

Antes, a sugestão automática preenchia `pelve` com os quadris, o que o nome não dizia. Agora são **duas medidas**:
`quadris` (centro do quadril do modelo) e `pelve` (cristas ilíacas, com ponto de partida estimado e conferência do profissional).
Não misturar as duas na comparação. Plano frontal de pelve e
quadril tem confiabilidade ruim ou heterogênea em pose (ICC ruim com vieses em PMID 33636458; queda pélvica com ICC de
0,59 a 0,77 em PMID 30005426): mostrar com "confirmar".

### Joelhos, pernas e pés

| id | Nome | Vistas | Pontos | Sugestão | O que o modelo marca | Devolve |
|---|---|---|---|---|---|---|
| `joelho-d`, `joelho-e` | Joelho direito / esquerdo | frente, costas | quadril, joelho, tornozelo do lado | Auto (23/25/27 ou 24/26/28) | centros articulares, não o trocânter, a interlinha nem o maléolo | ângulo interno (180° = reta) + `valgo`/`varo` |
| `linha-joelhos` | Linha dos joelhos (desnível) | frente, costas | joelho D, E | Auto (25/26) | centro do joelho, não a interlinha | ângulo com a horizontal e lado mais alto |
| `angulo-q-d`, `angulo-q-e` | Ângulo Q | frente | EIAS, centro da patela, tuberosidade da tíbia | À mão | — | ângulo entre as retas EIAS–patela (prolongada) e patela–tuberosidade |
| `linha-tornozelos` | Linha dos tornozelos (desnível) | frente, costas | tornozelo D, E | Auto (27/28) | centro do tornozelo, não o maléolo | ângulo com a horizontal e lado mais alto |
| `retrope-d`, `retrope-e` | Retropé | costas | 2 pontos da perna, 2 do calcâneo | À mão | — | ângulo + `valgo`/`varo` |
| `quadril-perfil` | Ângulo do quadril (tronco × coxa) | perfil | ombro, quadril, joelho | Auto (lado do perfil) | centros articulares, não o acrômio, o trocânter nem a interlinha | ângulo interno (180° = reta) + `flexão`/`extensão`; a palavra vai na foto |
| `joelho` | Ângulo do joelho | perfil | quadril, joelho, tornozelo | Auto (lado do perfil) | centros articulares | ângulo interno (180° = reta) + `flexão`/`hiperextensão`; a palavra vai na foto |
| `perna-vertical` | Perna contra a vertical (joelho–tornozelo) | perfil | joelho, tornozelo | Auto (lado do perfil) | centro do joelho e do tornozelo | ângulo da reta joelho→tornozelo com a vertical para baixo + `joelho à frente/atrás` |
| `tornozelo-perfil` | Ângulo do tornozelo (perna × pé) | perfil | joelho, tornozelo, calcanhar, ponta do pé | Auto (lado do perfil), com dois portões para o pé | centros do joelho e do tornozelo; calcanhar e ponta do pé do modelo | ângulo entre a perna (tornozelo→joelho) e o pé (calcanhar→ponta), 90° = neutro + `dorsiflexão`/`flexão plantar`; a palavra vai na foto |

Valgo e varo do joelho saem do produto vetorial entre a coxa e a perna, com o cuidado do lado e da vista (o teste
cobre os quatro casos: direito e esquerdo, de frente e de costas). No perfil, o joelho parado com BlazePose Heavy teve
RMSE de 15,49° em câmera lateral de celular (PMID 42976294) e o modelo *lite* do produto não foi avaliado: confirmar
sempre.

#### Quadril, joelho e tornozelo de perfil (o que a tela mostra)

Os três saem na foto com o **número e a palavra ao lado** ("174,3° flexão", "168,6° hiperextensão", "87,7° dorsiflexão"):
`Medida.sentidoNoRotulo`, lido em `itensDaAnalise` (`analise.ts`); só estas três medidas levam a palavra no rótulo (há teste
que trava a lista). O número é o **ângulo da articulação**: 180° é a linha reta no quadril (ombro–quadril–joelho) e no joelho
(quadril–joelho–tornozelo), e 90° é a posição neutra no tornozelo; a palavra diz para que lado. O quanto saiu da reta ou da
posição neutra vem no texto do resultado ("5,7° de afastamento da linha reta"). O número do joelho continua o ângulo interno
de antes, para as notas antigas seguirem comparáveis; por isso "179,3° flexão" quer dizer 0,7° de flexão, e não 179°.

- **Quadril:** a coxa à frente do prolongamento do tronco é `flexão`, atrás é `extensão` ("à frente" vem de para onde o paciente
  olha). O vértice é o quadril, então o tronco inclinado sobre a coxa na vertical também sai como flexão.
- **Tornozelo:** o pé é a reta do calcanhar à ponta (e não o chão), então um pé inclinado, com o calcanhar levantado, também é
  medido. A palavra vem só do ângulo, sem depender do lado do olhar. Se a ponta do pé estiver do lado contrário ao que o paciente
  olha (pé trocado ou pontos fora de ordem), o app mede, não escreve a palavra e pede para conferir a ordem dos pontos do pé
  (calcanhar primeiro). O arco desenhado é o ângulo do número, também acima de 90° (`Medida.retasOrientadas`, em `desenho.ts`);
  nas outras medidas de duas retas o arco continua sendo o ângulo agudo entre elas.
- **Pé do modelo:** sem o calcanhar ou a ponta do pé à vista, o tornozelo não é sugerido e o motivo aparece em "Não marquei".
  Com o calcanhar e a ponta colados (menos de 1/4 do comprimento da perna, joelho–tornozelo) ou com a ponta atrás do calcanhar
  (contra o lado do olhar, a partir de 10% do comprimento do pé para o lado), também não, e o motivo manda marcar o pé à mão.
  Os dois limites (0,25 e 0,1) são palpites razoáveis, não medidos: precisam de foto real.
- **Comparar avaliações:** como nas outras medidas com palavra, o comparador só subtrai se a palavra for a mesma nas duas. No
  quadril e no joelho isso evita subtrair flexão de extensão. No tornozelo, se o ângulo cruzar os 90° entre as fotos (de
  dorsiflexão para flexão plantar), a variação fica em branco mesmo o número sendo de um eixo só: compare os dois números à vista.
- **"Estimativa: confirme"** nos três (ver seção 1) e **nenhum texto de laudo** (hipóteses, músculos, alongamentos): não há
  fonte para ligar esses ângulos a achados, então ficam de fora do laudo por região.

### Ferramentas e referências (não são medidas de postura)

Ângulo livre, compasso, compasso com referência, ângulo de uma reta, ângulo entre retas (tipo Cobb), régua; e as
referências auxiliares nível, escala e altura. Não têm sugestão automática e não entram no resultado quando são
auxiliares. As seis ferramentas, o nível e a escala valem nas três vistas da postura e na vista `livre`
(`vistas: ['frente', 'costas', 'perfil', 'livre']`); a altura só vale nas três vistas da postura, porque só serve ao fio de
prumo (% da altura), que a `livre` não tem. Nenhuma medida de postura vale na `livre`.

### Análise livre (aba própria)

Uma foto avulsa para medir qualquer coisa (um movimento, uma articulação, uma curva), sem as quatro posições da sessão.
Mostra só as seis ferramentas livres e as duas referências da foto que servem a elas (nível e escala), com o mesmo editor da postura (`EditorDaFoto`: tocar para
marcar, arrastar, desfazer, limpar, zoom, lupa, nível, escala em cm, grade, estilo, baixar imagem). Não tem abas de posição,
"Pular posição", resumo da sessão, comparação com avaliação anterior nem o botão "Automático" (a marcação por pose é da postura:
o modelo nem é carregado na livre). Código: `src/components/angular/AnaliseLivre.tsx` (tela) e `src/hooks/useAnaliseLivre.ts` (estado).

- **Estado.** É o mesmo `EstadoSessao` e o mesmo reducer da sessão (`useSessaoPostural('livre')`), numa sessão de **uma** posição,
  `previstas: ['livre']`, com `nomeLivre`. É independente do estado da postura e fica na página: trocar entre "Postura em foto",
  "Análise livre" e "Análise em vídeo" não perde a foto nem os pontos de nenhum. Trocar o paciente reinicia os dois (com a pergunta de sempre).
  Toda consulta sobre o estado olha `previstas` (e não `VISTAS_DA_SESSAO`), por isso a livre e a postura convivem.
- **Uma análise = uma nota.** "Salvar análise" insere na primeira vez e depois ATUALIZA a mesma nota (confere a linha atingida; nota
  excluída é regravada com aviso; banco que recusa o update vira erro, nunca "salva"). Mudar o nome ou um ponto depois de salvar
  pede "Atualizar análise". "Nova análise livre" começa outra (pergunta antes se há marcação não salva). A foto nunca vai para o prontuário.
- **Nota.** `titulo` "Análise angular — análise livre: <nome>" (sem nome, "Análise angular — análise livre"); `descricao` pela mesma
  função da posição (pontos marcados manualmente); `dados_extras`: `vista: 'livre'`, `nome_livre` (texto limpo de até 80 caracteres,
  só se preenchido), `esquema: 2`, `sessao: { id, ordem: 1, previstas: ['livre'], iniciadaEm }`, `medidas`, `metodo: 'marcacao_manual'`, `opcoes`. Sem
  `lado_perfil` nem `pontos_ajustados`. O nome é limpo por `limparNomeLivre` (espaços repetidos e controles saem, corte em 80).
- **Não é posição da postura.** `lerDadosExtras` devolve `vista: 'livre'`, `posicao: null` e `nomeLivre`; sem posição, `agruparPorSessao`
  descarta a nota (como a de vídeo), então ela nunca é "avaliação anterior" de nenhuma posição, não entra em `sessoesComPosicao`,
  `escolherAnterior` nem `compararSessoes` (que só percorre `POSICOES_DA_NOTA`), e não derruba a leitura do histórico.
- **PDF.** "PDF desta análise" reaproveita `gerarRelatorioAngular` (`tituloDaAnalise: "Análise livre: <nome>"` no lugar de
  "Vista <posição>" no subtítulo), sem comparação e com as mesmas ressalvas de rodapé.
- **Outros leitores.** O portal do cliente e a linha do tempo do prontuário só mostram `titulo` e `descricao` da nota; nenhuma função
  de `supabase/functions` lê `dados_extras` de notas `analise_angular`.

## 6. O que a evidência sustenta e o que não prometer

**Pode afirmar** (com "estimativa" e "confirmar"): a fotogrametria estática tem boa confiabilidade quando o **mesmo
avaliador** repete, e uma foto bem posicionada por vista representa a postura em pé (PMIDs 31262579, 29281461,
25467608); o protocolo publicado usa três vistas com marcadores (PMID 21807260), o que respalda frente, perfis e costas;
a pose 2D é aproximada e a concordância depende do plano, da articulação, da tarefa e da pessoa (PMIDs 40526450,
36680411).

**Não prometer:** precisão clínica ou "alta precisão"; substituição de goniômetro, de foto com marcadores ou de análise
3D; decisão longitudinal precisa; diagnóstico, nota, escore ou faixa de normalidade de postura ou de carregamento do
cotovelo (a coluna Referência traz só o ideal geométrico e faixas com fonte: seção 11); medida de rotação (plano transversal) ou de posição da escápula; que o mesmo resultado sai de avaliadores ou
de configurações de câmera diferentes. Sem marcadores físicos, os pontos automáticos do MediaPipe **não são um "SAPO
validado"**.

**Lacunas declaradas** (não encontradas na busca): nenhuma validação do MediaPipe *lite* em foto estática ou corrida;
nenhum estudo de ângulo de carregamento por foto de celular contra goniômetro; nenhuma validação de escápula por foto.

## 7. O que foi cortado ou não foi feito, e por quê

- **Retropé automático:** o calcanhar (29/30) é só 1 dos 4 pontos; fica à mão. O calcanhar e a ponta do pé do modelo só entram
  no tornozelo de perfil.
- **Ângulo de carregamento automático:** desligado de propósito (`semAuto`): o desvio é pequeno e o erro do modelo no
  cotovelo e no punho não foi medido. Só à mão, com "confirmar com goniômetro".
- **Punho e escápula automáticos:** o modelo não tem o eixo da mão nem a escápula.
- **Não incluídos:** arco plantar e ângulo de progressão do pé (pedem foto dedicada do pé; o modelo não tem o
  navicular); espaço entre o tronco e o braço em cm e distância entre joelhos ou maléolos em cm (baixa prioridade;
  a régua e a escala já medem distâncias); borda medial da escápula em cm; rotação do úmero e posição das mãos (rotação
  não é medida em foto 2D; use a observação livre).
- **Perfil sem lado:** não há sugestão do outro braço; o lado mais visível é usado com aviso.

## 8. Compatibilidade com dados antigos

- Os ids anteriores continuam (`ombros`, `pelve`, `joelho-d`, `cva`...). Notas antigas de joelho de frente não têm
  `sentido`: o comparador só deixa de subtrair quando **os dois** têm sentido e ele mudou.
- O título da nota é só "Análise angular — vista <posição>", sem "(n de total)": a ordem e as posições previstas ficam em
  `dados_extras.sessao`. Notas gravadas antes com "(n de total)" continuam válidas; nada lê o título.
- `pelve` deixou de receber o centro do quadril do modelo; o resultado sugerido com ele é `quadris`. A `pelve` passou a receber um
  ponto de partida **estimado** e provisório (sem número até conferir): o que vai para a nota, o PDF e o comparador é sempre posição
  conferida pelo profissional, então nenhuma nota antiga muda e nada novo precisa de migração.
- A silhueta e as marcas de conferência (`silhueta`, `pelaSilhueta`, `conferidos`, `provisorias`) ficam só na memória da sessão: não
  entram no JSON da análise nem nas notas, e `VERSAO_DOS_PONTOS` não mudou (a definição dos pontos das medidas é a mesma).
- `cva`: os pontos trocaram de ordem (tragus, depois C7). O valor só usa o ângulo com a horizontal e os pontos não são
  gravados, então as notas antigas não mudam.
- `ombros-cm` é um **resultado a mais** (`ResultadoAnalise.medidaId === 'ombros'`, `unidade: 'cm'`), depois do
  `ombros` em graus; o rótulo desenhado na foto continua sendo o dos graus.
- A análise livre acrescenta só campos opcionais (`vista: 'livre'`, `nome_livre`, `sessao.previstas: ['livre']`): as notas sem eles, de
  qualquer época, continuam lidas do mesmo jeito e `lerDadosExtras` só devolve `nomeLivre` quando a vista é `livre`.
- `cabeca-ombros` foi **retirada** em 27/12/2026, com os resultados `-angulo-dir` e `-angulo-esq` (e, antes deles, `-ombro-dir`,
  `-ombro-esq` e `-topo`, do triângulo do pescoço de 15 a 16/12/2026). As notas já gravadas **não foram mexidas**: continuam no banco com
  esses resultados dentro de `dados_extras.medidas`. Quem lê é que não os mostra: `lerMedida`, em `sessao.ts`, descarta todo resultado
  cujo id seja o de uma medida aposentada ou comece com ele (`ehResultadoAposentado`, em `medidas.ts`; a lista é
  `MEDIDAS_APOSENTADAS`). Como todo o app lê as notas por `lerDadosExtras`, o resultado some de uma vez da lista da posição, da
  comparação, da evolução, do resumo por região e dos PDFs. Uma avaliação em que esse era o único resultado (na prática, só análise
  livre da cabeça) deixa de aparecer nas listas de avaliações; a nota segue no registro cronológico, com o texto de quando foi gravada.
  O laudo já liberado ao cliente guarda os próprios itens e não muda. Para aposentar outra medida, é só acrescentar o id à lista.
- `cifose` e `lordose` (4 pontos, ângulo agudo entre duas retas) continuam no catálogo e lidas como antes; `curvas-coluna`
  (5 pontos, ângulo de dobra em cada ápice) é uma medida nova ao lado delas, com ids próprios (`curvas-coluna`,
  `curvas-coluna-lordose`). Como o cálculo é outro, os valores das duas famílias **não são comparáveis entre si**: o comparador
  só pareia id com id.
- `cabeca-anterior` e `curvas-coluna` entram no catálogo depois de `cotovelo-perfil` e antes de `cva`; a ordem do array é a
  ordem da tela e do comparador, e as notas antigas não mudam. Em 26/12/2026 a ordem passou a ser a da cabeça aos pés
  (`regioes.ts`, seção 11): nada grava a posição da medida na lista, então nenhuma nota antiga muda.
- `cva` passou a ter sugestão automática do C7 (estimativa pelo contorno das costas) e entrou na lista de medidas que pedem
  "estimativa: confirme" (`ehMedidaParaConfirmar`). O valor e os pontos gravados são os mesmos de antes.
- Contrato aditivo: nenhuma nota antiga deixa de ser lida.

## 9. A validar com foto real

1. Para onde o paciente olha em cada perfil (seção 3): a regra é geométrica e nunca foi conferida com foto real de cada lado.
2. O rótulo direito e esquerdo do modelo **nas costas** (o teste de sanidade avisa, mas não há foto real de costas nos testes).
3. Os sinais de valgo, varo, flexão e à frente/atrás com uma foto real de cada caso (os testes usam pontos sintéticos
   com geometria conhecida).
4. Os limiares: visibilidade 0,5, diferença clara entre os lados de 1,0 e folga de 2% da largura são heurísticas.
5. O erro do modelo *lite* em cotovelo, punho e quadril na foto parada.
6. A margem superior do ombro pelo contorno do corpo (`ombrosPelaMargem`) foi conferida em **quatro capturas de tela de uma criança**
   (frente, costas e dois perfis), não em fotos originais: os pontos ficaram a 1 a 2% da altura do corpo dos que o profissional marcou
   à mão (a inclinação pode diferir 2 a 3°, mais com a pessoa pequena na foto). Os limites de 0,40, 0,25 e 0,15 da distância entre os
   ombros saíram dessas quatro fotos e precisam de mais casos (adulto, roupa larga, cabelo comprido, braço afastado).
7. As proporções da estimativa da crista ilíaca (1,45 para fora e 0,2 do tronco para cima) **nunca foram comparadas com a crista
   marcada por um profissional**: são um palpite para a alça cair perto. Antes de pensar em tirar a conferência, medir o erro em
   fotos com a crista marcada à mão.
8. As curvas da coluna pelo contorno das costas (`colunaPeloContorno`) foram calibradas em **duas fotos de perfil de uma criança**
   (cifose e lordose de 23 a 26° e 30 a 35°, conforme o modelo), sem comparação com radiografia e sem adulto, roupa folgada, cabelo
   comprido ou braço atrás das costas. As frações das janelas, o degrau de 0,06 e a leitura do sentido do olhar pelo nariz precisam de
   mais casos. Antes de usar os números sem conferir os pontos, comparar com a coluna marcada à mão por um profissional.
9. O quadril, o joelho e o tornozelo de perfil (`quadril-perfil`, `joelho`, `tornozelo-perfil`) **nunca foram testados em foto real
   com as pernas e os pés à vista**: as capturas de tela de fotos de perfil que deram origem a esta melhoria cortavam as pernas.
   Conferir em foto de corpo inteiro, de cada lado: se o calcanhar e a ponta do pé do modelo caem no lugar, se a palavra bate com o
   que se vê (flexão ou extensão do quadril, dorsiflexão ou flexão plantar), se o arco do tornozelo fica legível e se os limites do
   pé (1/4 da perna e 10% do pé) cortam só o que está errado. Descalço, de meia, de tênis e de calça comprida mudam o calcanhar e a
   ponta do pé.

## 10. Como acrescentar uma medida nova

1. Inclua a `Medida` em `MEDIDAS` e o id dela em `MEDIDAS_DA_REGIAO` (`regioes.ts`): a ordem da tela, do comparador e do PDF é a da
   região, da cabeça aos pés, e um teste trava medida sem região. Se o resultado aparece no PDF da sessão, dê a ele uma linha em
   `ESPECS` (`resumoPorRegiao.ts`) com a referência (ideal geométrico ou "Sem faixa validada"); sem linha, ele cai numa linha própria
   da região, com "Sem faixa validada".
2. Dê `sugerir` + `origemSugestao` **ou** `semAuto` + `motivoSemAuto`. Ponha os pontos sugeríveis primeiro.
3. Se disser um sentido, use só palavras de `SENTIDO`; se precisar de palavra nova, acrescente a `SENTIDO`, ao teste
   que trava a lista e a esta tabela, e avise quem cuida do comparador.
4. Definição neutra: o que o modelo marca, a cautela e "sem classificação". Faixa de normalidade só com fonte verificada e o OK do
   Rafael (seção 11); sem isso, "Sem faixa validada".
5. Ícone em `ICONE_MEDIDA` (e a letra em `LADO_MEDIDA` se o id terminar em `-d` ou `-e`).
6. Testes com pontos sintéticos de geometria conhecida, dos dois lados e das vistas em que a medida vale; depois
   desfaça a correção por um instante e confirme que o teste falha.

## 11. Ordem da cabeça aos pés, "alinhado" e resumo por região (26/12/2026)

Pedido do Rafael em 26/12/2026, depois de ver as fotos e o PDF de 9 páginas: a foto não dizia de que região era cada ângulo, a lista e
o PDF não seguiam um caminho (da cabeça aos pés), faltavam os valores fisiológicos e a curva da cervical. Ele aprovou quatro pontos,
descritos abaixo, com o que ficou de fora e por quê.

### Ordem da cabeça aos pés

- `src/lib/angular/regioes.ts` é a **única** tabela da ordem: sete regiões (Cabeça e pescoço, Ombros e braços, Tronco e coluna, Pelve e
  quadril, Joelhos, Tornozelos e pés, Corpo todo (fio de prumo)), cada uma com os ids das suas medidas. Dentro da região, as de frente e
  costas vêm antes das de perfil. `MEDIDAS` é ordenado por ela quando o módulo carrega (`ordenarCabecaAosPes`), então a lista da tela, o
  comparador de fotos e o PDF seguem a mesma sequência; a medida que abre selecionada é a primeira da lista, agora a da cabeça.
- Resultados com id composto (`ombros-cm`, `cabeca-anterior-cm`, `prumo-perfil-orelha-graus`) herdam a região e o lugar da medida de
  origem (vale o prefixo mais longo). Ferramentas livres e referências da foto (nível, escala, altura) não têm região e vêm depois, em
  "Outras medidas".
- O que **não** mudou: o texto da medida, o `sentido` e o que vai para o prontuário. A posição na lista não é gravada em lugar nenhum,
  então nota antiga nenhuma muda. Um teste (`angularRegioes.test.ts`) trava que toda medida do catálogo tem região e a ordem em si.
- As hipóteses musculares dos PDFs também saem da cabeça aos pés, com uma faixa por região (ver "Hipóteses musculares da cabeça aos pés", mais abaixo).

### Nome da região, número e lado em cada ângulo da foto

- `etiquetas.ts` e `leituraDasMedidas.ts`: cada medida ganha, nas margens da foto, uma caixa escura com o nome curto, o número e a palavra
  do lado, ligada por uma linha ao ponto da foto. Linhas de nível tocam a ponta do lado em que a caixa ficou. De perfil, o lado da caixa
  vem da face (costas ou frente) e de para onde o paciente olha.
- **Selos de quem é quem.** De frente e de costas, círculos "D" e "E" "do paciente" nos cantos de cima (o direito do paciente aparece à
  esquerda da imagem de frente e à direita de costas). De perfil, uma pílula como "Perfil direito · olha para a direita →".
- Só com zoom 1: com zoom, as caixas saem da tela e o número volta para junto do ponto que está sendo ajustado. As caixas aparecem também
  na imagem baixada e no PDF. O tamanho acompanha o "tamanho do rótulo" do estilo.

### "Alinhado" dentro de 3°

- **Regra.** Nas medidas com um ideal geométrico (0° para nível ou vertical, 90° ou 180° para ângulos e retas), se o desvio do ideal,
  arredondado a 1 casa, é de **até 3°** (`ERRO_DO_METODO_GRAUS`), a palavra do lado (valgo, varo, "à frente", "atrás", "D mais alto"...)
  dá lugar a "alinhado". **O número continua** (179,9° segue 179,9°): só a palavra muda. A lista de ids com ideal é `IDEAL_DA_MEDIDA` em
  `leituraDasMedidas.ts`.
- **Quem nunca é "alinhado":** ângulo craniovertebral, cifose e lordose, inclinação pélvica de perfil, retropé, protração do ombro,
  carregamento do cotovelo, punho, ângulo Q, fio de prumo e tudo em centímetros ou porcentagem: não há ideal geométrico com fonte.
- **Onde aparece:** na caixa da foto e na lista de resultados (o trecho que dizia o lado vira "alinhado (até 3° é o erro do método)", em
  `textoParaExibir`), na coluna Resultado da primeira tabela do PDF de uma posição (a palavra "Alinhado", ver "PDF de uma posição" mais abaixo)
  e na célula da tabela-resumo da sessão.
- **Onde não muda:** o texto gravado, o `sentido` (o comparador pareia as avaliações por essas palavras; ver seção 4) e o **laudo por
  região**, que continua com os critérios de `laudoPostural.ts` (até 3° dentro do erro; de 3° a 6° leve; acima de 6° acentuado, como
  critério da clínica).
- **Por que 3°:** é o `ERRO_DO_METODO_GRAUS`, escolhido entre o menor erro publicado em foto (2,6°, Heitz 2018) e um número redondo
  (`docs/laudo-postural-referencias.md`). Dentro dele o método não distingue o desvio de zero, e dar um lado a ele seria dizer mais do que a
  foto sabe.

### Coluna "Referência" do PDF da sessão: só o que tem fonte

`src/lib/angular/resumoPorRegiao.ts` monta a tabela-resumo (uma linha por medida, da cabeça aos pés, uma coluna por posição fotografada;
direito e esquerdo na mesma linha, "178,3° / 179,7°"). A coluna Referência traz:

- **O ideal geométrico** (0°, 90° ou 180°) com o erro do método de 3°. É geometria, não faixa de normalidade.
- **Ângulo craniovertebral.** Adulto (18 anos ou mais): "abaixo de 45,5° = cabeça à frente de moderada a grave" (Mostafaee 2024,
  [DOI](https://doi.org/10.1080/09593985.2022.2117581): 90 adultos de 20 a 50 anos, corte entre leve e moderada a grave). Idade desconhecida
  ou menor de 18 anos: o estudo de foto de meninas de 7 anos (mediana 58°, percentis 3 a 97 de 45° a 71°; Stolinski 2017,
  [DOI](https://doi.org/10.1186/s13013-017-0146-7)) mais o corte de adultos. O app só mostra o que o estudo mediu: não classifica.
- **Joelho de frente.** "Criança: o valgo muda com a idade" (Heath e Staheli 1993, PMID 8459023: em crianças de 2 a 11 anos, até 12° de
  valgo clínico está dentro do esperado; é o ângulo do exame, não o da foto, e o texto diz isso).
- **Cifose torácica e lordose lombar:** "Sem referência comparável". O número do app é a dobra no ápice entre dois trechos da curva,
  marcada sobre a pele; os estudos medem o ângulo entre as tangentes no começo e no fim da curva, que dá um número maior. Por isso os
  dois não se comparam, e nenhuma faixa entra.
- **O resto:** "Sem faixa validada". A legenda do PDF diz que isso significa "sem faixa de normalidade com fonte verificada: o app mostra
  só o número e o lado, sem classificar".
- As fontes são numeradas ([1], [2]...) na ordem em que aparecem na tabela, com a nota logo abaixo da legenda.

### Ângulo craniovertebral automático

- `sugerirCva` (`medidas.ts`) põe o **tragus** (a orelha, 7 ou 8 do lado do perfil) e o **C7** pelo contorno das costas (o primeiro dos
  cinco pontos de `colunaPeloContorno`, `origem: CVA_PELO_CONTORNO`). É uma **estimativa**: o C7 vem da silhueta, não do osso. A medida
  entrou na lista do "estimativa: confirme" (`ehMedidaParaConfirmar`), na tela e no PDF.
- Os dois pontos de C7 (o do ângulo craniovertebral e o primeiro de `curvas-coluna`) ficam na **mesma posição**, e pontos de medidas
  diferentes em coordenadas idênticas se movem juntos: arrastar o C7 de uma medida move o da outra. Sem contorno das costas, só o tragus
  é sugerido e o C7 é marcado à mão, como antes.

### Curva da cervical: decisão de não medir

Pergunta do Rafael: por que não há cifose e lordose da cervical? **Não foi construída**, e a tabela-resumo não tem linha para ela, porque
a foto não separa normal de alterado nessa região:

- **O normal é muito largo, e inclui cifose.** Lee 2012 ([DOI](https://doi.org/10.1097/BSD.0b013e318261f346), radiografia de 181 crianças
  sem queixa): lordose cervical média de −4,8 ± 12,0° (negativo é lordose), e 44,2% tinham cifose cervical. Virk 2020
  ([DOI](https://doi.org/10.2106/JBJS.19.01384), revisão e 84 voluntários sem queixa): três morfotipos normais, de cifótico (média −8,6°)
  a lordose grande (média 21,2°), e a conclusão de que a definição de normal é ampla.
- **O erro da foto é grande.** Gadotti 2013 ([DOI](https://doi.org/10.1016/j.jmpt.2013.09.002), 39 mulheres): o erro padrão da medida
  entre avaliadores foi grande e clinicamente relevante para a lordose cervical por fotogrametria, e a concordância visual entre
  avaliadores nas fotos foi ruim (κ = 0,37).
- O que existe da região continua: inclinação da cabeça, cabeça à frente do ombro e ângulo craniovertebral (a cabeça × ombros saiu em
  27/12/2026, ver §5 e §8). Duas ideias
  foram oferecidas ao Rafael e ele não as escolheu, então **não foram feitas**: uma cervical opcional (só o número, sem referência) e
  mostrar só o desvio em vez de "179,9°".

### Conferência entre as vistas

- `PARES_DE_VISTAS` compara a mesma medida em duas fotos. **Frente × costas:** cabeça, ombros, braços,
  cotovelos, pelve, quadris, joelhos, linha dos joelhos e dos tornozelos. **Perfil D × perfil E:** cabeça à frente, ângulo craniovertebral,
  protração, cotovelo, tronco, curvas, pelve de perfil, quadril, joelho, perna e tornozelo. Ficam de fora o alinhamento do tronco de
  frente e de costas (o lado dele é o da imagem, que se inverte), o punho (a mão muda de posição) e o braço de perfil (cada foto mostra
  um braço). O perfil sem lado (nota antiga) nunca é comparado.
- Cada leitura vira um desvio **com sinal** (valgo +, varo −; direito mais alto +, esquerdo mais alto −; flexão +, extensão −...), para só
  subtrair valores do mesmo lado do ideal. Sem lado claro, a medida não é comparada. Se a diferença, arredondada a 1 casa, é **maior que
  3°**, vira alerta (3,0° passa; 3,1° alerta).
- O alerta pinta de amarelo as duas células (com a marca "!" no PDF) e entra na caixa "Conferência entre as vistas (o app compara
  sozinho)", da cabeça aos pés, com as duas leituras e a diferença. O texto da caixa lista as causas possíveis (mudança real entre as
  fotos, câmera inclinada, pontos marcados em lugares diferentes) e pede para conferir antes de concluir: **o app não diz qual das duas
  está certa**. Sem alerta, a caixa diz que não houve diferença acima do erro do método.

### Como o PDF da sessão ficou (`relatorioSessao.ts`)

1. Título e a lista das posições. 2. **Resumo por região** (a tabela, com **um quadro sob cada medida que tem laudo**: lado mais alto ou mais
baixo, nível e grupos musculares; ver "PDF da sessão: quadro sob cada medida do resumo"), a caixa da conferência e, sob elas, as legendas e as
notas das fontes. 3. **Um bloco por posição**: a foto **uma vez só** (encolhe de 95 até 70 mm para caber, e duas posições dividem a página quando
cabem), a comparação com a avaliação anterior e o "Como foi medido". 4. Os membros superiores e as hipóteses musculares, estas da cabeça aos
pés, com uma faixa por região (seção seguinte).
5. Rodapé em **todas** as páginas (`FRASE_RODAPE_SESSAO`). O PDF de uma posição só (`relatorio.ts`) tem outro desenho, descrito na seção
"PDF de uma posição" mais abaixo.

### Hipóteses musculares da cabeça aos pés (pedido do Rafael, 26/12/2026)

- `secaoDeMusculos` (`laudoPostural.ts`) devolve os blocos na mesma ordem do resumo por região: pelo lugar da **primeira medida do bloco** na
  lista de `regioes.ts` (`ordemAnatomica`) e, na mesma medida, pela ordem das posições da sessão (frente, perfil direito, perfil esquerdo,
  costas). Dentro de um bloco as medidas seguem o catálogo (direito antes do esquerdo), mesmo que cheguem ao contrário. As frases "dentro do
  erro do método" e "sem hipótese" usam a mesma ordem, misturando as posições.
- Cada bloco leva `regiao` (o nome da lista de regiões; "Outras medidas" para o que não tem região, que na prática não acontece com id real).
- Os dois PDFs (`relatorioSessao.ts` e `relatorio.ts`) abrem um grupo por região com uma faixa clara (`desenharFaixaDeRegiao`, o mesmo estilo
  da faixa da tabela-resumo), **só quando a região muda**. A faixa e o primeiro bloco do grupo vão sempre juntos (a faixa nunca fica sozinha no
  fim da página), e o título da seção vai junto da primeira faixa. Se um grupo atravessa a página, a faixa não se repete: o nome da medida está
  no título de cada bloco.
- Não mudou: o texto de cada bloco (grupos, incômodos, o que a pesquisa mostra, fontes), a frase de abertura e o aviso da avaliação. A tela
  "Laudo por região" ficou por posição nesta etapa, porque é a tela de revisão (o profissional confirma ou descarta cada item, e a chave
  gravada é `posição:medida`); a ordem dela mudou depois, na seção 13.

### PDF de uma posição: resultado direto na primeira tabela (pedido do Rafael, 29/12/2026)

Pedido: o PDF de uma posição (`gerarRelatorioAngular`, em `relatorio.ts`) abria com números e frases corridas. Agora a **primeira tabela já diz
qual lado está mais alto e qual está mais baixo, o que o ângulo quer dizer e os grupos musculares que podem estar envolvidos**. Vale para
frente, costas, perfil direito e perfil esquerdo. O PDF da sessão (4 posições, `relatorioSessao.ts`) ganhou o mesmo resultado direto, em outro
desenho (a subseção "PDF da sessão: quadro sob cada medida do resumo", logo depois desta); a comparação passou a ser opcional nos dois PDFs
(último item desta seção).

- **Página 1.** Cabeçalho, foto (de 62 a 118 mm: ocupa o que a tabela deixa) e a tabela **Resultados**, com as colunas **Medida | Valor | Resultado |
  Músculos que podem estar envolvidos** ("hipóteses, a conferir no exame físico"). Sem a posição da foto (análise livre) a tabela se chama
  **Medidas** e tem só Medida e Valor.
  - *Valor:* o número em negrito, com `*` nas medidas que pedem conferência da marcação (`ehMedidaParaConfirmar`) e "Leve" ou "Acentuado" embaixo
    (os mesmos cortes do laudo: até 3° dentro do erro, de 3° a 6° leve, acima de 6° acentuado).
  - *Resultado:* um título em negrito e uma linha de apoio. Nas linhas de nível: "Ombro direito mais alto" e "esquerdo mais baixo", "Crista
    ilíaca esquerda mais alta", "Inclinada para a esquerda" e "orelha direita mais alta" (cabeça). Nos ângulos, a palavra do `sentido` dita por
    inteiro: "Joelho em valgo" e "joelho para dentro", "Quadril em flexão" e "coxa à frente do tronco", "Cabeça à frente do ombro". Dentro de 3°
    do ideal: **"Alinhado"** (cinza, sem lado e sem músculos). Medida sem lado nem sentido (protração, tronco de perfil, curvas da coluna): "-".
  - *Desenho do lado* (só frente e costas, nas linhas de nível acima de 3°): duas pontas com D e E, e a bolinha laranja marca a ponta mais alta.
    **Em frente o D fica à esquerda de quem olha; em costas, o E.** O desenho não mostra o tamanho do desnível (a legenda diz).
  - *Músculos:* "Tensos" e "Fracos" (e "Incômodo" só quando a região tem apenas incômodos), com o **lado já escrito** ("elevador da escápula, do
    lado esquerdo"). As frases genéricas do catálogo ("do lado mais alto", "do lado da inclinação", "do lado para onde a cabeça inclina") são
    trocadas pelo lado certo por `hipoteseComLado` (`laudoMusculos.ts`), sem mexer no catálogo. Medida que a foto não separa de normal leva
    "Só se o exame confirmar a alteração:" antes dos grupos; região sem estudo de apoio diz o motivo em itálico ("Sem hipótese com apoio em estudo
    (joelho em varo)"); medida que **tem texto de laudo** mas cujo laudo não define hipótese (o tronco de perfil, o tornozelo) diz "Sem hipótese
    definida".
  - *Medida sem texto de laudo* (30/12/2026): braço, cotovelo, desnível dos ombros em cm, cabeça à frente do ombro e quadril de perfil, fio de
    prumo e ferramenta livre com a posição da foto não têm entrada no catálogo (`CATALOGO`). A linha mostra o lado ou o sentido que a medida já
    sabe, o **título do Resultado em letra normal** (cor escura, sem negrito: o negrito é de quem tem laudo) e **"-"** na coluna dos músculos, sem
    "Leve" nem "Acentuado" e sem "Sem hipótese definida" (que daria a entender que existe um laudo). `resultadoDireto.ts` marca isso em
    `LinhaDoResultado.semLaudo` (só com a posição da foto; sem ela nada é "sem laudo", porque nenhuma medida tem laudo). Dentro de 3° continua
    "Alinhado", cinza.
  - A tabela só se divide **entre uma linha e outra**, com o cabeçalho repetido e o título "Resultados (continuação)". A legenda sob a tabela explica
    só o que aparece nela: "Alinhado", o desenho (D e E, bolinha laranja), o `*` e as medidas em cm.
  - A caixa **"Observações das medidas"** ("Leitura" quando não há coluna de resultado) só aparece se alguma linha tem frase que a tabela não diz:
    a ressalva do método (por exemplo "Não é o ângulo de Cobb"), o aviso da ordem dos pés e o texto das ferramentas livres.
- **Página 2.** Só com a caixinha da comparação marcada (ver o último item), a **tabela de comparação** (Medida | Agora | Antes (data) |
  Variação) e as notas de comparabilidade. Depois, "Detalhes das hipóteses: incômodos, condutas e fontes" (os blocos de sempre, com a faixa de
  cada região e o lado resolvido), a caixa amarela **"A avaliação do fisioterapeuta é necessária"** e a nota de como foi medido. **Sem repetir o
  que a tabela já diz** (30/12/2026): Tensos e Fracos não voltam; o incômodo não volta quando a tabela já o mostra no lugar dos músculos
  (região só com incômodo, como a linha dos joelhos; `linhasDoBloco(bloco, { semMusculos: true })` cuida disso); e não há mais as notas "Dentro
  do erro do método (3°), sem hipótese: …" e "Sem hipótese de grupo muscular com apoio em estudo (…): …" nem a frase "Nenhuma região acima do erro
  do método tem hipótese…", porque a tabela já diz "Alinhado" e o motivo. A seção "Detalhes das hipóteses" só abre se há ao menos um bloco. O
  PDF da sessão (4 posições) continua com as notas e a frase (`notasDaSecaoDeMusculos`, `TEXTO_SECAO_MUSCULOS_VAZIA`); o que mudou nele está
  na subseção seguinte.
- **Código.** `resultadoDireto.ts` (sem jsPDF: `resultadoDaMedida`, `musculosDoItem`, `linhasDoResultado`) decide o que escrever; `relatorio.ts`
  só desenha. `secaoDeMusculos(posicoes, idade, { ladoDoItem })` junta os blocos por posição, medida **e lado** (lados diferentes não se juntam) e
  `linhasDoBloco(bloco, { semMusculos: true })` tira Tensos e Fracos dos detalhes. Nada disso é gravado: é só exibição.
- **Limites (para dizer ao Rafael).** Os músculos são **hipóteses tiradas só da foto**, não diagnóstico, e só saem quando a posição da foto é
  conhecida. Até 3° é "Alinhado", sem músculos. Braço e cotovelo (sem texto de laudo) mostram "-"; tornozelo e outras medidas que têm laudo mas
  nenhuma hipótese no catálogo dizem "Sem hipótese definida". A linha dos joelhos só tem incômodo. No **tronco** o lado é "da foto" (a medida não
  sabe de que lado do cliente é), então os músculos mantêm "do lado da inclinação". Em perfil, protração, tronco, cifose e lordose não têm
  resultado direto ("-").
- **Comparação só quando marcada (pedido do Rafael, 30/12/2026).** A tabela de comparação ia sozinha para o PDF sempre que havia avaliação
  anterior. Agora a caixinha **"Incluir a comparação com a avaliação de DD/MM/AAAA"** (**desligada** de início) decide, nos **dois** PDFs, o da
  posição e o da sessão de 4 posições (botão do resumo e atalho da tela da posição):
  - Ela fica ao lado de "Incluir a foto com as marcações" na tela da posição (só com paciente escolhido) e ao lado de "Incluir as fotos" no
    resumo. É **um estado só na página** (`comComparacao` em `AnaliseAngular.tsx`): marcada numa tela, aparece marcada na outra. Volta a desligar
    ao trocar de paciente e em "Começar uma nova sessão".
  - O texto diz com **qual avaliação** vai comparar (`rotuloDaComparacaoNoPdf`, em `textosSessao.ts`): a data do dia de Brasília, "(de hoje)" se for
    do mesmo dia, "(data não informada)" se a avaliação não tem data. Sem avaliação anterior a caixinha fica **desligada e desabilitada**, com
    "…com a avaliação anterior (ainda não há)". O PDF da posição compara com a avaliação que a tela da posição escolheu e o da sessão com a que o
    resumo escolheria; quando são avaliações diferentes, o texto diz as duas ("… de 01/03/2026 (o PDF da sessão usa a avaliação de 01/04/2026)").
  - **Os avisos de comparabilidade** (`avisos` do PDF da posição e `avisosGerais` do da sessão: nível da foto diferente, posição que só estava na
    anterior, referência dos ombros mudada) só saem **junto** com a comparação. O cartão "Comparar com avaliação anterior" **na tela** não mudou:
    continua mostrando a comparação e os avisos, marcada a caixinha ou não.
  - Código: `useRelatoriosDaSessao(..., comComparacao)` em `useSessaoDoPaciente.ts` zera `anterior`, `avisos` e `avisosGerais` quando ela está
    desligada; `CaixinhaDaComparacao` (em `ResumoSessao.tsx`) é o componente das duas telas. A análise livre (`useAnaliseLivre`) não tem
    comparação e não mudou.
- **Testes.** `src/test/angularResultadoDireto.test.ts` (as regras de texto, de lado, de músculos e de "sem laudo"), o bloco "PDF de uma posição:
  resultado direto…" em `src/test/angularRelatorioSessao.test.ts` (frente, costas, os dois perfis, análise livre, tabela comprida, foto, braços e
  cotovelos em letra normal com "-", página 2 sem repetição; o simulador do jsPDF guarda o estilo da fonte para conferir o negrito), a seção
  "comparar com a avaliação anterior" de `src/test/analiseAngularSessao.test.tsx` (caixinha desligada de início, marcada e desmarcada, estado
  único entre as telas, reinício ao trocar de paciente e em nova sessão) e `src/test/angularComparacaoNoPdf.test.ts` (o texto da caixinha). O teste
  de costas confere que o desenho inverte (E à esquerda de quem olha) e que a bolinha laranja segue o lado do cliente.

### PDF da sessão: quadro sob cada medida do resumo (pedido do Rafael, 30/12/2026)

Pedido: o mesmo "resultado direto" do PDF de uma posição, agora no PDF da sessão de 4 posições (`gerarRelatorioSessao`). O desenho foi mostrado
com dados inventados e aprovado antes de ser construído ("Pode"). A tabela **Resumo por região** não mudou (Medida | uma coluna por posição |
Referência, os números, "alinhado" dentro de 3°, o lado, a marca "!" e a caixa da conferência entre as vistas). O que mudou:

- **Um quadro sob cada medida que tem laudo e saiu do "alinhado"** (fundo azul-claríssimo, com uma barra à esquerda):
  - *Barra:* vermelha no nível acentuado, amarela no leve e cinza quando a foto não classifica; vale o nível mais alto entre os itens do quadro.
  - *Coluna da esquerda:* **de onde vem a leitura** (em letra pequena: "Frente e Costas", "Perfil D e Perfil E" ou, nos pares, "Joelho D · Frente"),
    o **resultado em palavras** (negrito: "Ombro direito mais alto"), o **apoio** ("esquerdo mais baixo") e o **nível**. Se as posições juntas têm
    níveis diferentes, cada uma tem a sua linha ("Frente: Acentuado", "Costas: Leve"); se têm o mesmo, vai a palavra só.
  - *Coluna da direita:* "Tensos" e "Fracos" com o **lado já escrito** (as mesmas frases do PDF de uma posição, `hipoteseComLado`);
    "Só se o exame confirmar a alteração:" antes dos grupos quando a foto não separa de normal; "Sem hipótese com apoio em estudo (…)." ou "Sem
    hipótese definida" no lugar dos grupos.
  - **Posições que leem a mesma coisa viram um item só** (mesmo resultado, mesmo apoio e mesmos grupos; o nível pode ser diferente: frente e
    costas dos ombros, perfil D e perfil E do ângulo craniovertebral). Leituras **diferentes** (ombro direito mais alto de frente e esquerdo de
    costas) ficam em itens separados no mesmo quadro, na ordem das colunas, com uma linha fina entre eles. Nas linhas de par (joelho D e E,
    braço, carregamento, punho, ângulo Q, retropé) cada lado tem o seu item.
  - **Sem quadro:** a medida alinhada (a célula já diz), a que não tem texto de laudo (braço, cotovelo, medidas em cm, fio de prumo), o perfil
    de nota antiga (sem lado) e a análise livre.
  - A linha da tabela passa a medir "a medida + o quadro" e **nunca é cortada entre duas páginas**; o título "Resumo por região" reserva também
    o quadro das primeiras linhas, para não ficar sozinho no fim da página. O fundo amarelo da célula de alerta cobre só a linha da medida.
  - A legenda ganhou uma frase (`LEGENDA_DO_QUADRO`: o que é o quadro, a cor da barra, "hipóteses tiradas só da foto… não são diagnóstico"),
    logo depois da legenda do resumo e **só quando existe ao menos um quadro**.
- **Detalhes das hipóteses** (a seção "Possíveis grupos musculares e incômodos (hipóteses)", com o mesmo título e a mesma frase de abertura):
  sem "Podem estar tensos…" e "Podem estar fracos…" (já estão no quadro) e **sem repetir o que é igual**: blocos da mesma região, com a
  mesma hipótese, a mesma nota e a mesma ressalva viram um só (`juntarBlocosIguais`, em `laudoPostural.ts`), com as medidas de cada posição no
  título ("Frente: Ombros 7,2° (acentuado) - Costas: Ombros 5,6° (leve)"). Continuam: incômodos (quando a tabela não os mostra), "Se o exame
  confirmar", "O que a pesquisa mostra", as fontes, a faixa por região, as notas "Dentro do erro do método…" e "Sem hipótese de grupo muscular…"
  e o aviso da avaliação do fisioterapeuta. Medida diferente na mesma região continua em bloco próprio.
- **Palavra de baixo da célula de alerta.** "hiperextensão" quebrava ao meio ("hiperextensã" e "o") porque a célula de alerta é mais estreita
  (a marca "!" ocupa o canto do número). O texto de baixo agora usa a **coluna inteira** (`larguraSub`), passando por baixo da marca.
- **Código.** `quadroDoResumo.ts` (sem jsPDF) decide o que cada quadro diz: `leiturasPorPosicao` lê cada posição com os mesmos
  `linhasDoResultado` do PDF de uma posição, `itensDoQuadro` escolhe a medida de cada linha do resumo (a primeira da lista `ids` que a posição
  tem; nas linhas de par, uma por lado) e junta as posições que dizem o mesmo, e `nivelDoQuadro` dá a cor da barra. `LinhaDoResumo`
  (`resumoPorRegiao.ts`) ganhou `ids` e `par`. `relatorioSessao.ts` só mede (`medirItemDoQuadro`) e desenha (`desenharQuadro`). Nada disso é gravado:
  é só exibição. `NOME_DA_COLUNA` passou de `relatorioSessao.ts` para `quadroDoResumo.ts`.
- **Limites (para dizer ao Rafael).** Os grupos são **hipóteses tiradas só da foto**, para o fisioterapeuta conferir no exame físico, não diagnóstico.
  Duas posições com o mesmo resultado aparecem juntas mesmo com nível diferente (o nível de cada uma fica escrito). O PDF de uma posição não mudou
  com esta etapa. Nenhum texto do catálogo (`CATALOGO`, `MUSCULOS`) foi alterado.
- **Testes.** `src/test/angularQuadroDoResumo.test.ts` (as leituras por posição, os itens e a junção, a cor da barra, a legenda e
  `juntarBlocosIguais`), `src/test/angularResumoPorRegiao.test.ts` (`ids` e `par` de cada linha) e o bloco "PDF da sessão: quadro com o resultado e
  os grupos musculares sob cada medida do resumo" de `src/test/angularRelatorioSessao.test.ts` (o texto e a ordem de cada quadro, a cor da barra, o
  par de joelhos, lados diferentes, o que fica sem quadro, a legenda, o quadro logo abaixo da medida, o fundo do alerta, a tabela sem corte entre
  páginas em várias alturas de início, o título do resumo junto da primeira linha, os detalhes sem repetição e "hiperextensão" inteira). O simulador do
  jsPDF desse arquivo passou a guardar também os retângulos cheios e a cor de cada um (o jsPDF devolve a cor com até 1 de diferença por canal).

### O que ainda falta

- O ângulo craniovertebral automático e as etiquetas foram conferidos em fotos sintéticas e em testes; falta medir contra a marcação de um
  profissional em fotos reais (ver a seção 9).
- Se a cifose e a lordose passarem a usar o método das tangentes (que tem faixas infantis publicadas), o número muda e as notas antigas
  deixam de ser comparáveis: só com decisão do Rafael.

## 12. Análise estatística · modo POSTURAL: histórico, comparação, evolução e exclusão (27/12/2026)

Pedido do Rafael: ver o histórico das avaliações por foto de cada cliente dentro da Análise angular, comparar uma avaliação com outra e poder
excluir uma avaliação (três avaliações do mesmo cliente só apareciam em "exames complementares", sem comparação e sem como apagar). O desenho
foi mostrado antes e aprovado ("Pode"). **Não mudou nada no banco:** tudo lê as notas `analise_angular` e `laudo_postural` que já existiam.

### Onde fica

- Quarta aba da Análise angular, **"Análise estatística · modo POSTURAL"** (`?modo=estatistica`; sem o resto da tela de foto). Usa o paciente
  da barra de cima; sem paciente, só pede para escolher. `?agora=<id da sessão>` já deixa aquela avaliação em "Agora" na comparação (é o que
  o botão "Comparar com outra avaliação" do cartão do perfil usa).
- Três blocos, nesta ordem (`components/angular/AnaliseEstatistica.tsx`):
  1. **Avaliações do cliente** (`ListaDeAvaliacoes`): da mais recente para a mais antiga, com miniatura da primeira foto guardada, as
     posições feitas, "fotos guardadas / sem foto guardada", "pontos do método antigo", a situação do laudo e quem fez (você ou outro
     profissional da equipe). "Ver" abre o mesmo detalhe do cartão do perfil (`DetalheDaAvaliacao`); "Excluir avaliação" está em cada linha.
  2. **Comparar duas avaliações** (`ComparacaoDeAvaliacoes`): "Agora" (padrão: a mais recente) e "Antes" (padrão: a anterior à escolhida;
     nunca a mesma). Uma posição por vez, medidas **da cabeça aos pés** (`agruparPorRegiao`), com o marcador de variação (abaixo).
  3. **Evolução de uma medida** (`EvolucaoDaMedida` + `GraficoDeEvolucao`): gráfico e tabela de uma medida ao longo das avaliações.
- O cartão "Avaliação postural (biofotogrametria)" do perfil continua com o mesmo texto e a mesma lista. Ganhou "Evolução e comparação"
  (leva à aba), "Comparar com outra avaliação" (dentro da avaliação aberta, só com 2 ou mais avaliações com medidas) e "Excluir avaliação".
  **Nada disso aparece para o cliente**: o app dele continua lendo só o laudo liberado e nunca pede as notas de análise.

### Marcador da variação: "dentro de 3°" × "maior que 3°"

- A comparação e a tabela da evolução marcam cada variação em graus com **"dentro de 3°"** (a diferença cabe no erro do método da foto) ou
  **"maior que 3°"**. Em cm e % não há marcador (o erro de 3° é em graus). O limite é o mesmo `ERRO_DO_METODO_GRAUS` do laudo, inclusivo
  (3,0° ainda é "dentro de 3°"; compara depois de arredondar a 1 casa, como o número aparece na tela).
- **"Maior que 3°" não quer dizer que a postura mudou**, só que a diferença passou do erro do método. O texto da tela diz isso e pede para
  conferir se as duas fotos foram feitas do mesmo jeito. O app continua **sem** dizer "melhorou" ou "piorou", sem cor de bom/ruim (cinza e
  âmbar neutros) e sem prometer diagnóstico: a leitura clínica é do profissional.
- Referência do 3°: segundo o PubMed, Heitz PH, Aubin-Fournier JF, Parent É, Fortin C. *Test-retest reliability of posture measurements in
  adolescents with idiopathic scoliosis.* Spine J 2018;18(12):2247-2258, PMID 29746961, https://doi.org/10.1016/j.spinee.2018.05.006.

### Regras da evolução (`lib/angular/evolucao.ts`)

- Só entram medidas marcadas em **2 ou mais avaliações, na mesma posição** (uma medida de frente nunca se mistura com a de costas). O seletor
  agrupa por região, da cabeça aos pés; a medida que aparece em mais avaliações vem escolhida.
- `graus` guardado é só a grandeza; o **lado** vem de `sentido`/texto da medida. Medida que vale 0° quando alinhada (ombros, pelve, cabeça...) e
  que tem lado em todas as avaliações vira um eixo com sinal: acima do 0° um lado, abaixo o outro, e a linha cruza o 0° quando o lado muda.
  Com mais de dois lados diferentes, ou sem lado, o gráfico mostra só o tamanho do valor e o aviso diz que o lado está na tabela.
- Medida cujo alinhado é 90° ou 180° (ângulos) plota o próprio valor com a faixa de ±3° em volta do ideal.
- **Unidade diferente** da avaliação mais recente (graus × cm × %): o ponto fica fora do gráfico e aparece na tabela com o aviso. A tabela
  deixa a "variação sobre a anterior" em branco quando o lado ou a unidade mudou, como a comparação já fazia.
- **Referência diferente** (`mudancaDeReferencia`): ombros, pelve e cabeça tiveram a definição dos pontos trocada (`versao_pontos`). Entre duas
  avaliações em lados opostos da troca, a tabela avisa "pontos com referência diferente" e que a diferença pode não refletir mudança real.
  Ponto do método antigo aparece vazado no gráfico e com o selo "Pontos do método antigo".
- O gráfico é SVG desenhado com a largura real da caixa (`ResizeObserver`, com padrão de 640 px onde ele não existe, como no jsdom): o texto
  não encolhe no celular. Avaliações seguidas ficam à mesma distância, sem importar o intervalo de dias; os rótulos de data repetem a hora só
  quando duas avaliações caem no mesmo dia, e o ano só quando a série passa de um ano.

### Excluir avaliação (`lib/angular/excluirAvaliacao.ts`)

- "Excluir avaliação" apaga **de uma vez** as notas de todas as posições, a nota do laudo e as **fotos com as marcações** guardadas na pasta
  privada `exames-clientes/{paciente}/postural/{sessão}/`. É definitivo: não há lixeira. A confirmação diz o que vai sumir (posições, fotos,
  laudo e, se já foi liberado, que o cliente deixa de vê-lo no app) e só então apaga.
- **Só quem fez a avaliação pode apagar** (a regra do banco para `notas_prontuario` é "autor"): se qualquer nota da avaliação for de outro
  profissional, o botão fica travado com a explicação e, no servidor, `planejarExclusao` recusa antes de mexer em qualquer coisa. Mudar isso
  (o dono apagar a avaliação de qualquer um) exigiria mudar a regra do banco: não foi feito.
- **Ordem, para não deixar foto solta** (`excluirAvaliacaoPostural`): lê as notas direto do banco → confere o autor → remove as fotos e **lista a
  pasta de novo** (o `remove` do Storage não avisa quando a regra de acesso impede apagar um arquivo) → apaga todas as notas num comando só e
  confere que o número de linhas apagadas é o esperado. Se algo falha no caminho, a avaliação continua na lista e dá para tentar de novo;
  nenhuma nota é apagada antes de as fotos saírem.
- **Lixinho do registro cronológico:** em registro de posição por foto (`analise_angular` com posição) ou de laudo postural, apaga a avaliação
  **inteira** com as fotos (antes só apagava aquela nota e deixava as fotos soltas na pasta do cliente). A confirmação avisa que é a avaliação
  toda. Os outros registros (vídeo, análise livre, resto do prontuário) continuam sendo apagados um a um, como antes.
- Depois de qualquer tentativa (até a que falha) a tela atualiza as listas: histórico, cartão do perfil, registro cronológico e laudo aberto.
- **Guarda do prontuário.** Excluir é decisão clínica e definitiva. Se o conselho profissional ou o contador/advogado da clínica pedirem prazo
  de guarda, a alternativa é "arquivar" (esconder da lista, sem apagar). Ficou fora da primeira versão e entrou logo depois: seção 13.

### O que ficou de fora de propósito

- PDF só da comparação entre duas avaliações; excluir uma única posição; marcha em vídeo nesta aba; dono apagar avaliação de outro profissional.
  ("Arquivar" e a ordem da cabeça aos pés no "Laudo por região" ficaram de fora só da primeira versão e foram feitos na seção 13.)

### Testes

`angularAvaliacoes`, `angularVariacao`, `angularEvolucao`, `angularExcluirAvaliacao` (regras puras, a exclusão com Storage e banco falsos e
`sessaoDaNota`), `angularResumoTabela` (opções `agrupar`/`marcador` da tabela de comparação e o seletor de avaliação),
`analiseEstatisticaTela` (a aba inteira: lista, comparação, evolução e exclusão), `examesPosturaisCard` (cartão do perfil, com os botões só
para a equipe), `prontuarioTimelineExcluirAvaliacao` (o lixinho do registro cronológico) e `laudoSalvaAtualizaLista` (salvar ou liberar o laudo
refaz a lista de avaliações).

## 13. Arquivar avaliação e "Laudo por região" da cabeça aos pés (27/12/2026)

Pedido do Rafael ("Pode fazer os dois", depois de ver o desenho de cada tela): **(1)** um botão **Arquivar** que tira a avaliação da lista, da
comparação e da evolução sem apagar nada, e **(2)** a tela "Laudo por região" começar pela cabeça e terminar nos pés. **Não mudou nada no
banco** (nenhuma migração): a marca de arquivada fica dentro do `dados_extras` das notas que já existem.

### Arquivar (`lib/angular/arquivada.ts`, `arquivarAvaliacao.ts`)

- **Onde a marca fica.** `dados_extras.arquivada = { em: <ISO>, por: <id de quem arquivou> }` em **todas** as notas da avaliação (cada
  posição e o laudo). A avaliação conta como arquivada se **qualquer** nota tiver a marca, e a data é a mais antiga válida. Assim uma nota que
  ficou sem a marca (queda de rede no meio, versão antiga) não "desarquiva" a avaliação.
- **Regras (`alterarArquivoDaAvaliacao`).** Só o autor (a regra do banco para `notas_prontuario` é "autor"): se qualquer nota for de outro
  profissional, nada é alterado (`avaliacao_de_outro`). Arquivar só marca as notas que ainda não têm a marca (repetir não muda a data);
  restaurar só tira a marca das notas marcadas. As gravações vão em paralelo, mexem **só** no `dados_extras`, e cada uma precisa devolver
  exatamente 1 linha (a regra do banco recusa em silêncio, sem erro, quando o autor é outro). Se uma falhar, as que já tinham saído voltam
  ao que eram e a tela diz que não conseguiu; a avaliação nunca fica arquivada pela metade.
- **Quem reescreve o `dados_extras` por inteiro agora leva a marca junto**: salvar de novo uma posição (`atualizarNota` lê o `dados_extras`
  atual antes de gravar) e salvar ou liberar o laudo (`useLaudoDaSessao.salvar`). Sem isso, mexer numa avaliação arquivada a traria de volta
  para a lista.
- **Na tela.** Botão **Arquivar** (entre "Ver" e "Excluir avaliação") na lista da aba e no cartão do perfil; **sem pergunta**, porque nada
  é apagado: o aviso diz "Avaliação de dd/mm/aaaa arquivada." com **Desfazer**. Quando o laudo já tinha sido liberado, o aviso acrescenta
  "O cliente continua vendo o laudo que você liberou." Avaliação de outro profissional: botão travado, com o motivo escrito ao lado ("Só
  quem fez a avaliação pode arquivar ou excluir...").
- **"Arquivadas (n)"** (`data-testid="avaliacoes-arquivadas"`): seção recolhida, abaixo da lista da aba, com a linha de cada avaliação
  marcada "Arquivada em dd/mm/aaaa", **Restaurar**, **Ver** e **Excluir avaliação** (mostra as 8 mais recentes, com "Mostrar todas (n)").
  Quando todas as avaliações estão arquivadas, a aba e o cartão dizem isso (e não "nenhuma avaliação") e apontam para as arquivadas.
- **O que as arquivadas deixam de aparecer:** lista de avaliações em uso, escolha de "Agora" e "Antes" na comparação, evolução de uma
  medida, resumo do cartão do perfil e o "anterior" da tela de cada posição. Os hooks entregam `sessoes`/`avaliacoes` só com as em uso,
  `arquivadas` à parte e `todas`/`exames` sem filtro (o laudo precisa da lista inteira para casar cada sessão com o seu laudo).
- **O cliente não é afetado.** O app dele lê `exames` (todos os laudos liberados), não as listas filtradas: um laudo já liberado continua
  visível mesmo que o profissional arquive a avaliação. Se a ideia for esconder também do cliente, é outra decisão (e outro aviso).
- **Registro cronológico:** as notas de uma avaliação arquivada continuam no prontuário, com o selo **"Avaliação arquivada"**
  (`selo-avaliacao-arquivada`); o lixinho continua perguntando pela avaliação inteira.

### "Laudo por região" da cabeça aos pés (`components/angular/LaudoPorRegiao.tsx`, `agruparItensPorRegiao`)

- **Fotos uma vez só**, no alto ("Fotos com as marcações"), uma por posição que tem achados; tocar abre a foto ampliada (janela) e o botão de
  fechar volta. Foto que já não está na memória do aparelho nem guardada no prontuário aparece como indisponível, com o aviso de que os
  valores continuam na tela.
- **Achados por região, da cabeça aos pés**: "Cabeça e pescoço", "Ombros e braços", "Tronco e coluna", "Pelve e quadril", "Joelhos",
  "Tornozelos e pés" (e "Outras medidas" no fim, para o que não tem região). Cada título diz "n de m revisados". Dentro da região, a mesma
  medida segue a ordem das posições (frente, perfil direito, perfil esquerdo, costas) e cada cartão tem o selo da posição ("Frente · ver
  foto") que abre aquela foto. A ordem vem de `agruparItensPorRegiao`, que usa as mesmas funções da tabela-resumo e dos PDFs
  (`daCabecaAosPes`, `regiaoDaMedida`), então as três telas concordam.
- **O contador do alto** ("Sua revisão") passou a dizer "n de m **achados**" (antes dizia "regiões"): agora "região" é só o título do
  grupo, e o contador conta cada medida de cada foto.
- **O que NÃO mudou (de propósito):** a chave gravada da revisão continua `posição:medida`; o texto, a classificação, os botões
  Confirmado / Não confirmado / editar / levar para a avaliação, o aviso de pendentes e o botão "Liberar para o cliente" são os mesmos. O
  **laudo liberado ao cliente** ficou, neste dia, na ordem das posições; o Rafael pediu depois que ele também saísse da cabeça aos pés, e isso
  foi feito no mesmo dia (seção 14).

### O que ficou de fora de propósito

- Esconder do cliente o laudo de uma avaliação arquivada; arquivar uma posição só; arquivar avaliação de outro profissional (o banco só
  deixa o autor); lixeira com prazo para excluir (excluir continua definitivo); "presentear sessão" e outros pedidos antigos continuam como
  estavam.

### Testes

`angularArquivada` (marca e leitura), `angularArquivarAvaliacao` (planejar, gravar com banco falso, idempotência, marcas pela metade, outro
autor, desfazer a falha), `useAvaliacoesArquivadas` (os dois hooks: em uso × arquivadas, `exames` sem filtro, cliente), `analiseEstatisticaTela`
(arquivar, desfazer, restaurar, "Arquivadas" na aba), `examesPosturaisCard` e `examesPosturaisCardArquivar` (cartão do perfil, do botão ao
aviso), `atualizarListasDaAvaliacao` (o que a memória do app relê ou esquece depois de arquivar, restaurar e excluir),
`analiseAngularSessao` e `laudoSalvaAtualizaLista` (salvar de novo uma posição ou o laudo mantém a marca; se a leitura da nota falhar, nada é
regravado), `prontuarioTimelineExcluirAvaliacao` (selo) e, para a tela nova do laudo, `laudoPostural` (`agruparItensPorRegiao`, inclusive com as
posições chegando fora de ordem) e `laudoPorRegiaoTela` (regiões, fotos uma vez, janela da foto, ordem do laudo liberado).

Mutação (68 mudanças pequenas e propositais no código, cada uma precisa derrubar pelo menos um teste): as 68 foram derrubadas. A primeira
rodada deixou passar duas (a leitura que falha antes de regravar a nota e o que a memória faz com o laudo aberto ao arquivar), e a ordem das
posições dentro da região também não tinha teste; as três ganharam teste e foram derrubadas.

## 14. Laudo do cliente da cabeça aos pés (27/12/2026)

Pedido do Rafael ("Pode fazer o laudo do cliente também da cabeça aos pés"), depois de o laudo do profissional ter passado a sair por região
(seção 13). Agora o que o **cliente** lê segue a mesma ordem da tela de revisão e dos PDFs.

### Como funciona

- **Quem ordena:** `montarLaudoLiberado` (`lib/angular/laudoPostural.ts`), a função que monta o que é gravado ao liberar. Ela filtra só o que
  foi confirmado e marcado para o cliente e então ordena com `daCabecaAosPes` (a mesma da tela, da tabela-resumo e dos PDFs: região da medida
  e, dentro da mesma medida, frente, perfil direito, perfil esquerdo e costas; medida sem região vai no fim, na ordem em que chegou). A lista
  **fica gravada nessa ordem**, qualquer que seja a ordem de entrada. Por isso a tela do cliente e o texto da nota (`descricaoLiberada`, em
  `useLaudoDaSessao.ts`) só leem a lista como está, sem reordenar.
- **Uma peça só, quatro telas:** o laudo liberado é desenhado sempre por `components/paciente/LaudoPosturalCliente.tsx`. Ela aparece em
  Exames do cliente (`ExamesPosturaisCard doCliente`), na Evolução do cliente (nota do prontuário), na prévia do portal que o profissional vê
  (`PortalControleTab`) e no detalhe da avaliação do profissional (`DetalheDaAvaliacao`). As quatro mudaram juntas.
- **Linha "Foto de …" em cada achado** (por exemplo "Foto de frente", "Foto de perfil direito"): como agora achados de fotos diferentes ficam
  um ao lado do outro, o mesmo nome de medida pode aparecer duas vezes seguidas (Ombros da frente e Ombros das costas). A linha pequena e
  clara diz de qual foto veio cada um. Um achado gravado sem a posição (versão antiga do app) aparece sem essa linha.
- **Sem títulos de região para o cliente** (de propósito): o cliente vê poucos achados, e "Cabeça e pescoço", "Ombros e braços" etc. só
  poluiriam. O cartão e o desenho são os mesmos de antes. Se o Rafael quiser os títulos de região também para o cliente, é um pedido à parte.

### O que não mudou

- **Não existe PDF do laudo liberado para o cliente.** O que o cliente baixa ("Baixar meu histórico") não inclui o laudo postural, e os PDFs
  da posição e da sessão são gerados pelo profissional a partir das medidas (e já saem da cabeça aos pés desde a seção 11). Nada a mudar em
  PDF neste pedido.
- **Banco e revisão:** nenhuma migração. A chave da revisão continua `posição:medida`, o texto de cada achado é o mesmo, e a regra de
  quem vê o quê (só o confirmado e marcado para o cliente) é a mesma.
- **Laudos liberados antes:** na produção não havia nenhum laudo liberado quando isto foi feito (consulta só de contagem), então não houve o
  que converter. Se algum existir em outro ambiente, ele continua na ordem em que foi gravado até o profissional liberar de novo; não há
  conversão automática de laudos antigos (o item gravado guarda o nome da região, não o código da medida).

### Testes

`laudoPostural` (grupo `montarLaudoLiberado`: da cabeça aos pés, mesma ordem da tela, entrada embaralhada, mesma medida em duas fotos, só o
confirmado e marcado, texto e valor acompanham o achado, medida sem região no fim, lista de entrada intacta), `laudoPosturalCliente` (a peça
que o cliente vê: ordem como foi gravada, linha "Foto de …", valor e classificação, aviso de "não é diagnóstico", laudo sem achado, laudo
antigo sem posição), `examesPosturaisCard` (tela do cliente com achados de várias fotos), `laudoPorRegiaoTela` (o que a tela de revisão manda
gravar ao liberar) e `laudoSalvaAtualizaLista` (o texto da nota segue a mesma ordem).

Mutação (21 mudanças pequenas e propositais no código, cada uma precisa derrubar pelo menos um teste: sem ordenar, dos pés à cabeça, sem a ordem
das posições na mesma medida, vai o que não foi marcado ou confirmado, comparador invertido, medida sem região primeiro, foto errada no achado,
texto do profissional trocado pela sugestão, cliente lendo a lista ao contrário, sem a linha "Foto de …", texto da nota ao contrário): as 21 foram
derrubadas. A primeira rodada deixou passar uma (a linha "Foto de …" aparecendo vazia quando o achado não tem posição: o teste procurava o texto com
um espaço no fim, que o navegador apara); o teste foi corrigido e a mudança derrubada.
