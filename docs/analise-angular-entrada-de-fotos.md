# Análise angular: entrada de fotos e arquivos

O que cada lugar da Análise angular faz quando o profissional escolhe uma foto, quais formatos aceita, o que diz quando recusa
e o que ainda não foi visto num celular de verdade. A regra é uma só, em `src/lib/angular/arquivoDeImagem.ts`.

## Duas ações em cada foto

Em cada posição (frente, perfil direito, perfil esquerdo, costas), na Análise livre e em cada painel do Comparador há duas ações,
escritas e separadas, com pelo menos 44 px de altura e anel de foco:

- **Escolher da galeria**: um rótulo com cara de botão que embrulha o campo de arquivo (`accept="image/*"`, sem `capture`, sem `multiple`).
  Tocar nele abre o seletor do aparelho pelo próprio navegador, sem código no meio.
- **Tirar a foto**: a câmera do app (`CameraNivel`). O nome acessível continua "Tirar a foto no app".

No Comparador os painéis vazios são estreitos (cerca de 157 px em 390 px de tela): ali os dois botões ficam um sobre o outro, para o
texto "Escolher da galeria" caber na própria caixa. Medido no Chrome em 390, 360 e 320 px, claro e escuro: o texto e o ícone ficam dentro
da caixa do botão, e a página não rola na horizontal. Com duas colunas (como era) o conteúdo passava das bordas em 390 px.

A caixa tracejada deixou de ser um rótulo: tocar no texto ou na margem dela não abre mais nada. Os botões ficam no alto da caixa
(acima da barra de baixo do celular). Com a foto na tela, a área "Trocar a foto desta posição" repete as duas ações com texto
(antes eram dois ícones sem texto na barra, com o ícone de câmera abrindo a galeria).

Não foi colocado `capture` no campo da galeria nem `.heic` no `accept`: relatos de busca (não verificados em aparelho) dizem que
`capture` leva direto à câmera e que `.heic` no `accept` faz o Safari converter JPEG e PNG para HEIC.

## O que é aceito

O `File.type` vem da extensão do arquivo e pode chegar vazio ou genérico (visto no Chrome: `IMG_0004.HEIC` e arquivo sem extensão
chegam com tipo vazio). Por isso o tipo sozinho não decide:

1. Tipo `image/*` vale (inclui SVG, como antes).
2. Tipo vazio ou `application/octet-stream` vale pela extensão: jpg, jpeg, jfif, png, webp, avif, gif, bmp, heic, heif (maiúsculas valem).
3. Sem tipo e sem extensão de imagem, o começo do arquivo decide (JPEG, PNG, GIF, WebP, BMP, AVIF, HEIC); se nem isso reconhecer, o app tenta abrir.
4. Qualquer outro tipo (PDF, texto, vídeo) é recusado, mesmo com nome de foto. Vídeo com tipo vazio ou genérico e extensão de vídeo
   (mp4, m4v, mov, webm, 3gp) também é recusado, dizendo que é vídeo.
5. Arquivo acima de 50 MB (escolha de projeto, não medida) é recusado antes de ler. Arquivo vazio é recusado só **depois** da leitura:
   o `File.size` que o seletor informa não decide (hipótese, não vista em aparelho: um seletor poderia informar 0 para um arquivo legível).

Só o primeiro arquivo vale. Se vierem vários, o app usa o primeiro e avisa quantos foram escolhidos (nenhum campo tem `multiple`).

O arquivo escolhido é **copiado para a memória** antes de qualquer outra coisa, e só então o campo é zerado (para a mesma foto poder
ser escolhida de novo). Assim o app não depende do `File` original depois de o seletor fechar nem de ele ficar válido durante a
pergunta de "trocar a foto". Isto é mitigação de hipótese: no Chrome de mesa o `File` continua legível depois de zerar o campo.

A leitura tem o mesmo limite de 20 s da abertura (escolha de projeto, não medida): se o arquivo não terminar de ser lido (foto ainda
baixando da nuvem), o app desiste, avisa "Não consegui ler o arquivo. Ele pode ter sido movido ou ainda estar baixando. Escolha a foto
de novo." e as duas ações da posição voltam a funcionar. Sem esse limite, uma leitura que nunca termina deixaria galeria e câmera
desligadas naquela posição até recarregar a página (simulado no Chrome; o gatilho real não foi visto em aparelho).

## Preparo da foto

`prepararFoto` abre e reduz a foto a 2000 px no maior lado. Agora tem limite de 20 s (mesmo limite que o vídeo espera pelos metadados),
e se só a redução falhar a foto que já abriu fica como veio. O Comparador passou a usar o mesmo preparo (antes guardava 8000x6000 inteiro).

Enquanto a foto é lida e preparada, aparece "Preparando a foto…" e as duas ações ficam desligadas, só no lugar da foto escolhida (a
posição, o painel do comparador ou a análise livre). O aviso já aparece durante a cópia do arquivo para a memória, porque foto que
ainda está na nuvem (Google Fotos, iCloud) pode demorar para ser lida: isso é mitigação de hipótese, não foi visto em celular.
Duas escolhas seguidas no mesmo lugar: vale a última, mesmo que a primeira (mais lenta) termine depois (`usePreparoDeFotos`).
Se a tela fecha antes de o arquivo terminar de ser lido, o app nem começa a abrir a foto.

A foto é aberta **antes** de perguntar "Trocar a foto desta posição?". Foto que não abre não apaga pontos nem faz a pergunta à toa; ao
cancelar, o endereço da foto nova é solto (a regra é uma função só, `perguntarTrocaDaFoto`, usada pelas posições, pela Análise livre e
pelo Comparador). No Comparador, trocar a foto de um painel com pontos agora também pergunta, e abrir a câmera num painel com pontos
pergunta **antes** de abrir (como na sessão); a foto tirada depois entra direto, sem segunda pergunta.

Foto que abre mas tem uma faixa lisa de uma cor só embaixo é avaliada por uma amostra de 32 x 64 pixels (`avaliarFotoAberta`):

- Faixa de **25% ou mais** da altura (arquivo cortado): a foto entra, com um aviso de 8 s para conferir.
- Faixa de **90% ou mais** da altura (JPEG danificado que abre todo cinza, câmera tampada): a foto é **recusada** como danificada, não
  entra na posição e a posição segue sem foto. Não esperamos que uma foto de paciente chegue perto disso, mas isso não foi medido em fotos reais.

Os dois valores (25% e 90%) são escolhas de projeto, não medidas em fotos reais: foi visto no Chrome que o JPEG cortado de teste fica
com a metade de baixo preta e o danificado todo cinza, e nenhuma das 17 fotos válidas de teste (sintéticas) deu aviso. Uma parede lisa
e grande embaixo de uma foto real (até 89% da altura) pode dar o aviso de 25%, mas não é recusada.

## Mensagens de recusa (todas ficam 8 s na tela)

Onde a tela tem o botão **Tirar a foto** (as quatro posições, a Análise livre e os painéis vazios do Comparador), as frases de "grande
demais", HEIC, imagem que não abre e foto danificada sugerem usá-lo. Onde esse botão não existe (avatar da arte do Instagram, diálogo
da câmera com erro, botões só com ícone do Comparador) a frase termina em "Escolha outra foto." ou equivalente: nenhuma manda usar um
botão que não está na tela. A coluna "sem o botão" é a frase padrão; a "com o botão" muda só o fim.

| Causa | Sem o botão da câmera | Com o botão da câmera |
|---|---|---|
| Não é imagem (PDF, texto) | Esse arquivo não é uma imagem. Escolha uma foto (JPEG, PNG ou outro formato de imagem). | igual |
| É vídeo (pelo tipo ou pela extensão) | Esse arquivo é um vídeo, não uma foto. Para analisar vídeo, use a aba “Análise em vídeo”. | igual |
| Arquivo vazio (depois de ler) | Esse arquivo está vazio. Escolha outra foto. | igual |
| Grande demais | Essa imagem é grande demais para abrir (N MB). Escolha uma foto menor. | ... Escolha uma foto menor ou use “Tirar a foto”. |
| Não deu para ler (ou a leitura passou de 20 s) | Não consegui ler o arquivo. Ele pode ter sido movido ou ainda estar baixando. Escolha a foto de novo. | igual |
| HEIC que o aparelho não abre | Esse formato (HEIC) não abre neste aparelho. Escolha a foto em JPEG ou PNG. | ... em JPEG ou PNG, ou use “Tirar a foto”, que já salva em JPEG. |
| Imagem que não abre | Não consegui abrir essa imagem. Ela pode estar danificada ou ser grande demais para este aparelho. Escolha outra foto. | ... Escolha outra foto ou use “Tirar a foto”. |
| Foto quase toda lisa (90% ou mais) | Essa foto está quase toda lisa, de uma cor só: o arquivo pode estar danificado (ou a câmera estava tampada). Escolha outra foto. | ... Escolha outra foto ou use “Tirar a foto”. |
| Demorou mais de 20 s | A foto demorou demais para abrir. Tente de novo ou escolha uma foto menor. | igual |

Aviso (não recusa) de foto cortada, 25% ou mais: "Essa foto tem uma faixa lisa, de uma cor só, ocupando grande parte dela. Pode estar cortada
ou incompleta: confira antes de marcar os pontos."

HEIC não é recusado de saída: o app tenta abrir (o Safari talvez abra) e só diz "formato HEIC" se a abertura falhar.

## Câmera do app que não abre

A frase diz a causa (bloqueada, sem câmera no aparelho, câmera em uso, navegador sem câmera pelo app) e o diálogo mostra
**Escolher da galeria**. A foto escolhida ali passa pela mesma validação e vale como uma captura (sem inclinação do sensor).
"Pular" continua disponível: pular a posição é uma escolha do profissional.

**A sequência só anda quando a foto entrou.** O diálogo entrega a foto (da câmera ou da galeria) e espera: enquanto ela é aberta e
preparada aparece "Preparando a foto…" e captura, galeria e pular ficam desligados; uma segunda captura que chegue junto é ignorada.
Se a foto entrou, o diálogo diz "<posição> guardada." e segue para a próxima posição. Se não entrou (arquivo que passou na escolha mas
não abre, HEIC que não abre, foto toda lisa), o aviso com a causa sai, o diálogo **fica na mesma posição**, não escreve "guardada." e a
posição segue sem foto. Fechar o diálogo durante a espera deixa a foto entrar na posição e não reabre a câmera. Neste diálogo as frases
de recusa não mandam "usar Tirar a foto" (o botão da câmera é o que falhou).

**Na Análise livre e no Comparador o diálogo é diferente:** ele fecha assim que entrega a foto, e o aviso com a causa aparece depois. Se a foto
não abrir, o profissional precisa tocar em "Tirar a foto" de novo. Não aparece "guardada." nessas telas e nenhuma frase cita botão ausente.

## Guia da câmera: nível, distância e altura

A câmera do app (`CameraNivel`) mostra três conferências antes de fotografar, cada uma com uma frase do que fazer (regras em
`src/lib/angular/guiaDeCaptura.ts`, tela em `CameraNivel.tsx` e `NivelDaCamera.tsx`). Nenhuma trava o botão "Tirar foto".

- **Nível.** O sensor do celular dá duas leituras (`useInclinometro`): a inclinação **de lado** (a que já era gravada e corrige o giro
  da foto depois) e a **elevação da câmera**, para onde ela aponta, para cima ou para baixo (`elevacaoDaCamera`). Esta segunda é nova
  e não tem como ser corrigida depois: câmera apontando para cima ou para baixo entorta as retas verticais (fio de prumo) e muda as
  proporções. Limites: 1° de lado e 2° para cima ou para baixo. As frases dizem a direção ("Gire o celular para a esquerda",
  "Aponte a câmera um pouco para baixo"). Na tela: uma linha colorida que é o horizonte de verdade e gira quando o celular está torto, e uma régua
  com uma bolinha na direita (chega ao fim com 10°). A leitura aparece em passos de 0,2° para o texto não tremer; a inclinação gravada
  na foto continua sem arredondar.
- **Distância.** É a regra de enquadramento que já existia (`avaliarEnquadramento`): corpo inteiro, cabeça e pés sem corte, ocupando de
  55% a 90% da altura do quadro e no centro. Passou a ser dita como distância ("Afaste-se um pouco"). Não há metros: o app não sabe o campo
  de visão da câmera, então a distância é medida pelo tamanho do corpo no quadro. A dica fixa é "a 2 a 3 m do paciente".
- **Altura.** Com a câmera reta, o centro do quadro é a altura dela (a linha branca "câmera"). O quadril do paciente (pontos 23 e 24 do
  modelo, os que ele enxerga bem) deve ficar nessa linha, e uma marca "quadril" mostra onde ele está. Fora de 10% da altura do corpo no quadro (cerca de
  17 cm em 1,70 m) diz "Suba o celular" ou "Desça o celular", "um pouco" até 20% e "bastante" acima. A altura **só é conferida com o nível
  bom**: com a câmera inclinada, o centro do quadro não é a altura dela.

Quando as três estão certas aparece "Tudo certo. Pode fotografar." e a moldura fica verde. Sem o modelo do corpo (sem internet) a distância mostra só a dica
e a altura não opina; sem o sensor (computador, permissão negada, celular deitado) o nível diz a causa e a altura não opina. Se a
permissão do sensor for negada (iPhone), aparece o botão "Ativar o nível", que pede a leitura de um toque.

**Os limites são escolhas de projeto, não valores publicados.** O estudo de validação do SAPO (Ferreira et al., 2010, PMID 20668624,
https://doi.org/10.1590/S1807-59322010000700005) usou câmera reta em tripé fixo a 1,63 m, a 1,9 e a 2,52 m do paciente, com a câmera
perpendicular aos planos do corpo e cerca de 0,5 m de folga acima e abaixo do corpo. Ele **não** diz para pôr a câmera na altura do quadril
e não dá tolerância de inclinação. A altura no quadril, a faixa de 55% a 90%, o "2 a 3 m" e os limites de 1°, 2° e 10% são decisão do projeto.

**Sinal do sensor.** O iPhone e o Android trocam o sinal dos três eixos da aceleração. A elevação usa o eixo z com o sinal do eixo da tela
mais alinhado com a gravidade, e o sinal do produto não muda (testado com as duas convenções e com o celular deitado de lado). Isso foi
provado em conta e em teste, **não num celular de verdade**: se num aparelho a bolinha andar para o lado errado, é o primeiro lugar a olhar.

## Marcação automática (pose)

O modelo vem de endereços externos. Passados 20 s o app desiste, avisa "demorou demais" e o botão Automático volta (antes
ficava girando para sempre). A foto nunca se perde: ela entra antes, e a falha do modelo é só um aviso no painel. Quando o modelo nem
rodou, o painel não diz mais "O modelo não marcou nenhuma medida". O carregamento continua por baixo e uma nova tentativa o aproveita.

## Outras entradas

- **Foto do avatar da arte do Instagram**: usa o mesmo botão e a mesma regra; a falha diz a causa.
- **Vídeo** (`AnaliseVideo`): mp4, m4v, mov, webm e 3gp com tipo vazio ou genérico passam a ser aceitos pela extensão. Fluxo e mensagens iguais.
- **Abrir análise (.json)**: não mudou; valida pelo conteúdo, não pelo tipo.

## O que NÃO foi visto num celular de verdade

Tudo foi provado em Chrome de mesa (Chromium, Linux), com toque simulado, e em testes de componente. Não foram vistos: o seletor nativo do
iPhone e do Android (galeria, Fotos, Arquivos, Drive); Safari, PWA instalado, WebView do Capacitor (não há projetos android/ios no
repositório: permissões nativas de câmera e de fotos continuam sem conferência); que `File.type` cada origem entrega; se o iOS
converte HEIC; tempo e memória de fotos de 12 a 48 MP em celular; se o `File` fica legível depois de zerar o campo no celular
(a cópia na memória protege disso, mas a hipótese não foi reproduzida); `requestPermission` do sensor de inclinação do iPhone sendo pedido
fora de um toque (`CameraNivel`; se falhar, o botão "Ativar o nível" pede de um toque); o guia de nível, distância e altura (sinal da elevação, bolinha e
horizonte no sentido certo, altura do quadril com um paciente de verdade, legibilidade das marcas ao ar livre); se algum seletor informa `File.size` 0 para um arquivo legível (por isso o
tamanho zero deixou de recusar antes da leitura); se os limites de 25% e de 90% de faixa lisa servem para fotos reais de pacientes
(o de 90% recusa a foto; os dois são valores de projeto, sem medida em fotos reais); e se o toque duplo em "Tirar foto" (duas fotos
em 100 a 300 ms) guarda duas posições: o app só ignora a captura que chega enquanto a anterior ainda está sendo preparada.

Se a galeria continuar sem funcionar no celular do dono, o teste mais útil é ler a mensagem exata que aparece (agora diz a causa) ou,
com depuração remota, o `file.type`, `file.name` e `file.size` do arquivo escolhido.
