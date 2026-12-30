# Laudo postural por região — referências para classificação

Levantamento feito em 14/12/2026 no PubMed, para o laudo por região que foi
desenhado e aprovado no formato. **Ainda não foi para o app.** Rafael confere
esta lista antes de qualquer faixa entrar no código.

Regras já decididas pelo Rafael:
- todo achado da foto é **possibilidade**, a confirmar com teste físico;
- o cliente só vê o que o profissional revisou, confirmou e pode ter reescrito.

## Conclusão principal

Na maioria das regiões **não existe faixa publicada de normal / leve / acentuado
para ângulo medido em foto**. O estudo brasileiro de referência (Ferreira 2011,
USP, 115 adultos, SAPO) concluiu que pequenas assimetrias são o padrão normal
de quem está em pé: 88% tinham alguma inclinação da cabeça.

Por isso a proposta é classificar em dois passos:

1. **Dentro do erro do método / acima do erro do método.** Isso tem base: em
   adolescentes, a menor mudança que a foto consegue detectar entre duas
   sessões (MDC90) variou de **2,6° a 10,3°** conforme o ângulo (Heitz 2018).
2. **Leve / acentuado**, só onde existe corte publicado (tabela abaixo). Onde
   não existe, o limite é **critério da clínica**, definido pelo Rafael, e o
   laudo diz isso ("critério da clínica", e não "referência científica").

## Por região

Legenda: ✅ tem corte publicado · ⚠️ só valores descritivos ou população
diferente · ❌ sem corte encontrado

| Região (vista) | O que medimos | Referência | Situação |
|---|---|---|---|
| Cabeça (anterior) | inclinação lateral pela linha dos lóbulos das orelhas (desde 15/12/2026; antes, orelha ou olho sugerido pelo modelo) | Ferreira 2011: assimetria pequena é normal; sem corte | ❌ critério da clínica |
| Ombros (anterior) | desnível da margem superior dos ombros (desde 15/12/2026; antes, centro do ombro sugerido pelo modelo) | Ferreira 2011 mediu os acrômios: 68% com ombro direito mais baixo; sem corte | ❌ critério da clínica |
| Pelve (anterior) | desnível do ponto mais alto da crista ilíaca (desde 15/12/2026; antes, "crista ou espinha") | Ferreira 2011 mediu as EIAS: sem corte | ❌ critério da clínica |
| Joelhos (anterior) | alinhamento frontal | Heath e Staheli 1993: dos 2 aos 11 anos, valgo de até 12° é normal (média de 8° aos 4 anos, < 6° aos 11). **Atenção:** é o ângulo tibiofemoral clínico, não o ângulo da foto | ⚠️ usar só como orientação |
| Cabeça para a frente (lateral) | ângulo craniovertebral | Mostafaee 2024: corte de 45,5° separa leve de moderado/grave (adultos de 20 a 50 anos). Em crianças não achei corte validado | ✅ adultos · ⚠️ crianças |
| Ombro (lateral) | protração | Mostafaee 2024: o ângulo do ombro **não** discriminou gravidade | ❌ critério da clínica |
| Pelve (lateral) | anteversão | não achei corte em foto | ❌ critério da clínica |
| Joelho (lateral) | hiperextensão | revisão de 2025: nenhum método por foto tem validade e confiabilidade comprovadas | ❌ só descritivo |
| Escápulas (posterior) | desnível | sem corte | ❌ critério da clínica |
| Coluna (posterior) | desvio lateral | a foto não classifica escoliose: só indica o teste de Adams com escoliômetro | → teste físico |
| Calcanhares (posterior) | valgo do retropé | sem corte em foto; o pé levemente pronado é o normal, e mais ainda em crianças (Redmond 2008) | ❌ critério da clínica |
| Lateral, crianças de 7 a 10 anos | curvas sagitais | Stolinski 2017: percentis por idade em foto. **A conferir** no texto completo se os ângulos batem com os nossos | ⚠️ a conferir |

## Testes físicos (confirmação) com corte publicado

| Teste | Corte | Fonte |
|---|---|---|
| Teste de Adams + escoliômetro (ATR) | ≥ 5° rastreio; **≥ 7°** reduz falso-positivo e é o mais usado para encaminhar | Jiang 2026; SOSORT 2016 |
| Escore de Beighton (hipermobilidade) | crianças ≥ 5 (Junge 2013); o corte varia com idade e sexo (Singh 2017); menores de 5 anos > 4 (Romeo 2016) | ver links |
| Queda do navicular | ≥ 10 mm = pé plano flexível (em adultos) | Aenumulapalli 2017 |
| Foot Posture Index | o normal é levemente pronado (+4); crianças têm escore maior | Redmond 2008 |
| Thomas modificado | confiabilidade melhora controlando a pelve; sem corte único | Eimiller 2024 |

Sem corte publicado encontrado (fica a critério do profissional): resistência
dos flexores profundos do pescoço em crianças, comprimento do trapézio superior
e do peitoral menor, e Trendelenburg (positivo ou negativo, sem graus).

## O que o app pode afirmar com segurança

- "Dentro / acima do erro do método" (Heitz 2018), para todo ângulo.
- Uma comparação entre sessões **só** deveria contar como mudança quando passa do
  erro do método. Isso **ainda não** é regra do módulo: a comparação hoje mostra
  só a variação numérica (pendência para uma próxima etapa).
- Cabeça para a frente em **adultos** (corte de 45,5°).
- Testes físicos com corte (Adams com ATR, Beighton, navicular).

O resto vira **critério da clínica**, com o rótulo visível no laudo.

## Decidido pelo Rafael (14/12/2026) e implementado

1. Modelo de dois passos aceito.
2. Regiões sem corte publicado: **até 3° = dentro do erro do método; acima de 3°
   até 6° = leve; acima de 6° = acentuado** ("critério da clínica"). O valor de 3°
   é o `ERRO_DO_METODO_GRAUS` em `src/lib/angular/laudoPostural.ts`: escolhido
   entre o menor erro publicado em foto (2,6°, Heitz 2018) e um número redondo;
   muda num lugar só.
3. Ângulo craniovertebral: só adultos (18 anos ou mais) têm classificação, pelo
   corte de 45,5°; abaixo dele, "acentuado (referência publicada)". Crianças e
   idade desconhecida ficam sem classificação.
4. Sem classificação (o normal não é 0° ou a medida é estimativa): inclinação da
   pelve de perfil, curvas torácica e lombar, ombro para a frente, calcanhar.

Como funciona no app: aba "Laudo por região" no resumo da sessão de análise
angular. As fotos com as marcações aparecem **uma vez só**, juntas no alto (toque
para ampliar). Embaixo, os achados vêm agrupados **por região, da cabeça aos pés**
(Cabeça e pescoço, Ombros e braços, Tronco e coluna, Pelve e quadril, Joelhos,
Tornozelos e pés); cada achado diz de qual foto veio ("Frente · ver foto") e traz a
classificação, as hipóteses, o teste físico para confirmar e a conduta "se
confirmar". O profissional marca Confirmado / Não confirmado, pode reescrever o
texto e escolhe o que vai para o cliente. (Até 27/12/2026 a tela era por posição;
só a ordem mudou. Os textos, as classificações e o que fica gravado são os
mesmos, e o laudo que o cliente lê também sai da cabeça aos pés, com a linha "Foto de …" em cada achado.) A revisão fica numa nota
`laudo_postural` (uma por sessão, `referencia_id` = id da sessão). Ao liberar,
a nota guarda só o que foi confirmado e marcado (`dados_extras.liberado`).

Portal do cliente: a análise angular crua deixou de aparecer; o laudo só
aparece depois de liberado. A foto **não** vai para o cliente: hoje as fotos
ficam só na memória do aparelho do profissional e não são gravadas no
servidor. Mandar a foto ao cliente exige guardá-la, o que é decisão de LGPD do
Rafael.

## Grupos musculares, incômodos e alongamentos (15/12/2026)

Pedido do Rafael: o laudo (PDF) não mostrava os possíveis grupos musculares nem os
possíveis incômodos, nem dizia que a avaliação do fisioterapeuta é necessária.
Implementado em `src/lib/angular/laudoMusculos.ts` (dados) e
`laudoPostural.ts` (regras), na aba "Laudo por região" e **nos dois PDFs** (uma
posição e sessão).

Regras:
- Tudo é **hipótese tirada da foto**, para o fisioterapeuta conferir no exame físico.
  O texto diz "podem estar", nunca "estão".
- Cada região traz: grupos que **podem estar tensos ou encurtados**, que **podem
  estar fracos ou inibidos**, **possíveis incômodos**, e o que alongar / fortalecer
  **se o exame confirmar**.
- Cada bloco diz **o quanto a pesquisa sustenta** (separado para músculos e para
  incômodos): *pesquisa consistente*, *limitada*, *conflitante* ou *hipótese clínica,
  sem estudo conferido*. O que não tem estudo conferido **aparece como hipótese
  clínica** e não ganha fonte inventada.
- Dentro do erro do método (até 3°) **não há hipótese**; as regiões entram numa frase
  "dentro do erro do método, sem hipótese". Joelho em varo, joelho em flexão no perfil,
  calcanhar em varo e cabeça para a frente acima de 45,5° também ficam sem hipótese
  (não há estudo conferido que sustente).
- Medidas que a foto não separa de normal (pelve de perfil, curvas torácica e lombar,
  ombro para a frente, calcanhar) mostram os grupos **condicionados ao exame físico**.
- Abaixo de 18 anos (ou idade desconhecida) a cabeça para a frente e o joelho em valgo
  ganham uma nota extra (sem corte validado; em adolescentes não se achou associação
  com dor no pescoço; valgo é normal na infância).
- Todo PDF angular traz o aviso **"A avaliação do fisioterapeuta é necessária"**, com
  o texto completo, mesmo quando não há hipótese.
- O portal do cliente **não mudou**: o cliente só vê o que o profissional confirmou e
  marcou; músculos e incômodos não entram no laudo liberado.

O que a pesquisa conferida mostra (resumo; os textos exatos estão em `MUSCULOS`):

| Região | Músculos | Incômodos | Fontes conferidas no PubMed |
|---|---|---|---|
| Cabeça para a frente | limitada (flexores profundos menos ativos em dor cervical crônica; exercício aumenta a ativação) | **conflitante** (adultos sim; adolescentes não) | Falla 2004, Jull 2009, Sheikhhoseini 2018, Mahmoud 2019, Prins 2008 |
| Ombro para a frente | limitada (alongar peitoral + fortalecer escápulas; fortalecer foi melhor que só alongar, n=20) | hipótese clínica | Wang 1999, Yoo 2018, Chaudhuri 2023 |
| Joelho em valgo | **conflitante** (fraqueza do quadril × valgo) | **conflitante** (dor femoropatelar) | Alzahrani 2021, Rabelo 2017, Heath e Staheli 1993 |
| Pelve, quadris, linha dos joelhos | hipótese clínica; Trendelenburg não prova fraqueza do glúteo médio | hipótese clínica; perna mais curta inclina a pelve e curva a coluna | Raczkowski 2010, Kobayashi 2020, Schmid 2026 |
| Pelve de perfil / lordose | hipótese clínica (síndrome cruzada inferior: achados inconclusivos) | **conflitante** (lordose e pelve não diferem entre quem tem e não tem dor lombar) | Zahari 2024, Laird 2014, Sugavanam 2025 |
| Calcanhar em valgo | hipótese clínica | **consistente** para dor na canela (estresse tibial medial), como fator de risco e medido fora da foto | Neal 2014, Kamel 2024, Redmond 2008 |
| Escápulas | limitada (estudo de 20 homens) | hipótese clínica | Park 2015 |
| Cifose | hipótese clínica | hipótese clínica | Chaudhuri 2023, Prins 2008 |
| Cabeça, ombros, tronco, joelho de lado (hiperextensão) | hipótese clínica | hipótese clínica | Ferreira 2011, Negrini 2018, Nichele da Rosa 2025 |

Limites que o Rafael precisa saber:
- Não achei estudo que confirme, **a partir de foto**, a ligação entre o desvio e um
  músculo específico. Por isso a maioria das linhas de músculo é *hipótese clínica*.
- A revisão da "síndrome cruzada inferior" (Zahari 2024) diz que a evidência é
  inconclusiva; ela não foi usada como prova.
- O sinal de Trendelenburg (usado no teste do joelho) **não** prova fraqueza do glúteo
  médio (Schmid 2026, bloqueio experimental dos nervos). O texto do catálogo
  continua com esse teste; vale rever.
- O PDF não conhece a revisão do profissional: lista as hipóteses de todas as regiões
  acima do erro, mesmo as que ele marcou "não confirmado" na aba do laudo.
- No PDF as hipóteses vêm **da cabeça aos pés**, com uma faixa por região (Cabeça e pescoço,
  Ombros e braços, Tronco e coluna, Pelve e quadril, Joelhos, Tornozelos e pés); as frases
  "dentro do erro do método" e "sem hipótese" seguem a mesma ordem. Só a ordem e as faixas
  mudaram: o texto de cada hipótese e as fontes são os mesmos.

## Músculos na primeira tabela do PDF de uma posição (pedido do Rafael, 29/12/2026)

O PDF de uma posição passou a mostrar, **na primeira tabela**, o lado mais alto ou mais baixo e os grupos musculares que podem estar
envolvidos (código e desenho em `docs/analise-angular-medidas.md`, seção 11). O que isso muda na parte de evidência:

- **Nenhuma afirmação nova.** Os grupos são os de `MUSCULOS` (`laudoMusculos.ts`), com as mesmas fontes e o mesmo grau de apoio da pesquisa. A
  tabela traz só "Tensos" e "Fracos" sob o título "Músculos que podem estar envolvidos (hipóteses, a conferir no exame físico)". Os incômodos,
  as condutas, o que a pesquisa mostra e as fontes continuam na página dos detalhes.
- **O lado é escrito a partir do que a medida já grava.** As frases genéricas do catálogo ("do lado mais alto", "do lado da inclinação", "do lado
  para onde a cabeça inclina") viram "do lado direito" ou "do lado esquerdo". Na cabeça, o lado dos músculos é o da inclinação (orelha direita
  mais alta = cabeça inclinada para a esquerda).
- **Até 3° (erro do método): "Alinhado", sem lado e sem músculos.** Região sem estudo de apoio diz o motivo ("Sem hipótese com apoio em estudo
  (joelho em varo)"); a que a foto não separa de normal leva "Só se o exame confirmar a alteração:". Medida que tem texto de laudo mas nenhuma
  hipótese diz "Sem hipótese definida", que **não** quer dizer "sem alteração".
- **Medida sem texto de laudo (braço, cotovelo e outras que o catálogo não cobre): "-" nos músculos e título em letra normal** (30/12/2026). O
  catálogo não tem hipótese nem nível para elas, então o PDF não escreve "Sem hipótese definida" (que sugere um laudo que concluiu nada) nem
  "Leve" ou "Acentuado": só o valor e o lado que a medida já sabe. Nenhum texto de hipótese foi criado por isso.
- **A página dos detalhes não repete a tabela.** Saíram as notas "Dentro do erro do método (3°), sem hipótese: …" e "Sem hipótese de grupo
  muscular com apoio em estudo (…): …" (a tabela já diz "Alinhado" e o motivo) e o incômodo de uma região que só tem incômodo (a tabela já o
  mostra no lugar dos músculos). O PDF da sessão de 4 posições continua com as notas (e ganhou o quadro sob cada medida do resumo, em 30/12/2026;
  ver `docs/analise-angular-medidas.md`, seção 11).
- **Tronco:** a medida só sabe o lado **da foto**, não o do cliente. O título diz "Inclinado para a direita da foto" e os músculos ficam como "do
  lado da inclinação".
- O texto do catálogo continua sendo decisão do Rafael (item 1 de "Decisões ainda pendentes"): esta mudança não altera nenhum texto de hipótese.

## "Alinhado" e coluna Referência do PDF da sessão (decisão do Rafael, 26/12/2026)

Detalhes de código e do PDF em `docs/analise-angular-medidas.md`, seção 11. Aqui, o que tem fonte:

- **"Alinhado"** (palavra que substitui valgo, varo, "à frente", "atrás" e "D mais alto") vale quando a medida está a até **3°** do ideal
  geométrico (0°, 90° ou 180°), que é o `ERRO_DO_METODO_GRAUS` desta página. O número continua visível. Vale na foto, nas listas, no
  PDF e na tabela-resumo. **O Laudo por região não mudou**: continua com até 3° dentro do erro, de 3° a 6° leve e acima de 6° acentuado, e
  o limite de 6° segue sendo critério da clínica e só aparece lá, não no PDF da sessão.
- **A coluna Referência só traz o que tem fonte** (e o que não tem diz "Sem faixa validada"):
  - ideal geométrico com o erro de 3° (geometria, não faixa de normalidade);
  - ângulo craniovertebral: adulto (18 anos ou mais) pelo corte de 45,5° (Mostafaee 2024); idade desconhecida ou menor de 18 anos, o
    estudo de foto de meninas de 7 anos (Stolinski 2017: mediana 58°, percentis 3 a 97 de 45° a 71°) mais o corte de adultos;
  - joelho de frente: "Criança: o valgo muda com a idade" (Heath e Staheli 1993, ângulo clínico, não o da foto);
  - cifose e lordose: **"Sem referência comparável"**. O número do app é a dobra no ápice entre dois trechos da curva marcada sobre a
    pele. Stolinski 2017 mede a cifose torácica e a lordose lombar pelo ângulo entre as **tangentes** ao contorno do corpo (C7–T1 e
    T12–L1; T12–L1 e L5–S1), que dá um número maior: os dois não se comparam, e nenhuma faixa entra.
- **Cervical: sem curva, de propósito.** O normal da cervical é muito largo e inclui cifose (Lee 2012: radiografia de 181 crianças sem
  queixa, lordose média de −4,8 ± 12,0° e 44,2% com cifose cervical; Virk 2020: três morfotipos normais, de cifótico a lordose grande), e na
  foto o erro entre avaliadores é grande para a lordose cervical (Gadotti 2013). Uma curva por foto não separaria normal de alterado.
  Continuam as medidas da região que têm leitura própria: inclinação da cabeça, cabeça à frente do ombro e ângulo
  craniovertebral. Cervical opcional (só o número) e mostrar só o desvio em vez de "179,9°" foram oferecidas ao Rafael, que não as escolheu: **não foram feitas**.

## Decisões ainda pendentes do Rafael

1. Revisar o texto-padrão de causas, testes e condutas por região
   (`CATALOGO` em `src/lib/angular/laudoPostural.ts`) **e os grupos musculares e
   incômodos** (`MUSCULOS` em `src/lib/angular/laudoMusculos.ts`), principalmente as
   linhas marcadas como hipótese clínica.
2. Se a foto deve ir para o cliente (exige guardar a foto no servidor).
3. ~~Se o laudo entra também no PDF da sessão.~~ Feito em 15/12/2026, a pedido do
   Rafael: entram as hipóteses e o aviso; a revisão do profissional não filtra o PDF.
4. Se o PDF deve deixar de fora as regiões que o profissional marcou "não confirmado".
5. ~~Se o PDF da sessão (4 posições) também ganha o lado mais alto ou mais baixo e os músculos no "Resumo por região".~~ Feito em 30/12/2026, a
   pedido do Rafael: um quadro sob cada medida do resumo (resultado em palavras, nível e grupos), mantendo a coluna Referência; os detalhes das
   hipóteses não repetem o quadro nem os blocos iguais.

## Fontes (via PubMed)

- Ferreira EA et al., 2011. *J Manipulative Physiol Ther* — https://doi.org/10.1016/j.jmpt.2011.05.018
- Ferreira EA et al., 2010. Validação do SAPO. *Clinics* — https://doi.org/10.1590/S1807-59322010000700005
- Heitz PH et al., 2018. MDC de índices posturais por foto. *Spine J* — https://doi.org/10.1016/j.spinee.2018.05.006
- Fortin C et al., 2012. Confiabilidade de índices posturais por foto. *Physiotherapy* — https://doi.org/10.1016/j.physio.2010.12.006
- Mostafaee N et al., 2024. Corte do ângulo craniovertebral. *Physiother Theory Pract* — https://doi.org/10.1080/09593985.2022.2117581
- Heath CH, Staheli LT, 1993. Ângulo do joelho em crianças. *J Pediatr Orthop* (PMID 8459023)
- Stolinski L et al., 2017. Foto e normas de 7 a 10 anos. *Scoliosis Spinal Disord* — https://doi.org/10.1186/s13013-017-0146-7
- Nichele da Rosa et al., 2025. Joelho sagital por foto, revisão. *J Bodyw Mov Ther* — https://doi.org/10.1016/j.jbmt.2025.02.003
- Negrini S et al., 2018. SOSORT 2016. *Scoliosis Spinal Disord* — https://doi.org/10.1186/s13013-017-0145-8
- Jiang HT et al., 2026. ATR ≥ 5° vs ≥ 7°. *Front Pediatr* — https://doi.org/10.3389/fped.2026.1901184
- Junge T et al., 2013. Beighton em escolares. *BMC Pediatr* — https://doi.org/10.1186/1471-2431-13-214
- Singh H et al., 2017. Cortes de Beighton por idade. *Rheumatology* — https://doi.org/10.1093/rheumatology/kex043
- Romeo DM et al., 2016. Beighton em pré-escolares. *J Pediatr* — https://doi.org/10.1016/j.jpeds.2016.05.072
- Aenumulapalli A et al., 2017. Queda do navicular. *J Clin Diagn Res* — https://doi.org/10.7860/JCDR/2017/26566.10059
- Redmond AC et al., 2008. Normas do Foot Posture Index. *J Foot Ankle Res* — https://doi.org/10.1186/1757-1146-1-6
- Eimiller K et al., 2024. Thomas modificado. *Int J Sports Phys Ther* — https://doi.org/10.26603/001c.120899
- Mahmoud et al., 2019. Cabeça para a frente e dor no pescoço. *Curr Rev Musculoskelet Med* — https://doi.org/10.1007/s12178-019-09594-y
- Sheikhhoseini et al., 2018. Exercício na cabeça para a frente, revisão com meta-análise. *J Manipulative Physiol Ther* — https://doi.org/10.1016/j.jmpt.2018.02.002
- Chaudhuri et al., 2023. Fisioterapia na síndrome cruzada superior, revisão com meta-análise. *Cureus* — https://doi.org/10.7759/cureus.45471
- Falla et al., 2004. Flexores profundos do pescoço na dor cervical crônica. *Spine* — https://doi.org/10.1097/01.brs.0000141170.89317.0e
- Jull et al., 2009. Exercício e ativação dos flexores profundos. *Man Ther* — https://doi.org/10.1016/j.math.2009.05.004
- Prins et al., 2008. Postura e fatores psicossociais na dor de crianças e adolescentes. *Physiother Theory Pract* — https://doi.org/10.1080/09593980701704089
- Wang et al., 1999. Alongamento do peitoral e fortalecimento escapular. *Arch Phys Med Rehabil* — https://doi.org/10.1016/s0003-9993(99)90084-9
- Yoo et al., 2018. Retração escapular × alongamento do peitoral. *J Phys Ther Sci* — https://doi.org/10.1589/jpts.30.584
- Park e Yoo, 2015. Serrátil anterior e trapézio superior em escápula alada ou inclinada. *J Back Musculoskelet Rehabil* — https://doi.org/10.3233/BMR-140458
- Neal et al., 2014. Pé pronado e síndrome do estresse tibial medial. *J Foot Ankle Res* — https://doi.org/10.1186/s13047-014-0055-4
- Kamel et al., 2024. Exercício do pé curto na dor femoropatelar. *J Orthop Surg Res* — https://doi.org/10.1186/s13018-024-04688-x
- Laird et al., 2014. Lordose e inclinação da pelve com e sem dor lombar. *BMC Musculoskelet Disord* — https://doi.org/10.1186/1471-2474-15-229
- Sugavanam et al., 2025. Postura e dor lombar, revisão. *Disabil Rehabil* — https://doi.org/10.1080/09638288.2024.2385070
- Zahari et al., 2024. Síndrome cruzada inferior e marcha, revisão de escopo. *Med J Malaysia* (PMID 38555902)
- Alzahrani et al., 2021. Força do quadril e valgo dinâmico do joelho. *Int J Environ Res Public Health* — https://doi.org/10.3390/ijerph18147669
- Rabelo et al., 2017. Fraqueza do quadril e valgo dinâmico na dor femoropatelar. *Braz J Phys Ther* — https://doi.org/10.1016/j.bjpt.2017.10.002
- Raczkowski et al., 2010. Diferença no comprimento das pernas e escoliose funcional. *Arch Med Sci* — https://doi.org/10.5114/aoms.2010.14262
- Kobayashi et al., 2020. Diferença de 20 mm ou mais e escoliose em crianças. *Asian Spine J* — https://doi.org/10.31616/asj.2019.0374
- Schmid et al., 2026. Sinais de Trendelenburg e Duchenne e paralisia glútea experimental. *Clin Biomech* — https://doi.org/10.1016/j.clinbiomech.2026.106931
- Lee CS et al., 2012. Alinhamento sagital da coluna em 181 crianças sem queixa (cervical). *J Spinal Disord Tech* — https://doi.org/10.1097/BSD.0b013e318261f346
- Virk S et al., 2020. Os três morfotipos sagitais da cervical normal, revisão e voluntários sem queixa. *J Bone Joint Surg Am* — https://doi.org/10.2106/JBJS.19.01384
- Gadotti IC et al., 2013. Confiabilidade da postura craniocervical por fotos e radiografias. *J Manipulative Physiol Ther* — https://doi.org/10.1016/j.jmpt.2013.09.002
- Kistner F et al., 2012 e 2013. Mochila e ângulo craniovertebral em crianças. *Work* — https://doi.org/10.3233/WOR-2012-1289 · *Pediatr Phys Ther* — https://doi.org/10.1097/PEP.0b013e31827ab2f7

## Pontos dos ombros, da pelve e da cabeça (decisão do Rafael, 15/12/2026)

- **Ombros:** o desnível é medido entre a **margem superior** dos dois ombros. O modelo de detecção sugere o centro da
  articulação, que fica abaixo da margem; por isso o app pede para arrastar cada ponto até a margem e conferir com a lupa.
  Quando os pontos ficam onde o modelo sugeriu, a frase do método avisa.
- **Pelve:** o desnível é medido entre o **ponto mais alto da crista ilíaca** de cada lado, marcado à mão, e sai também
  em centímetros quando há escala (a linha dos quadris sugerida pelo modelo continua separada e não é a crista).
- **Não é o mesmo ponto do estudo:** Ferreira 2011 mediu acrômios e EIAS. Nossos pontos são outros, então os valores do
  estudo (ex.: 68% com ombro direito mais baixo) servem só de contexto, nunca de corte. O app não usa corte numérico.
- **Cabeça (lóbulos):** a inclinação da cabeça passou a ser medida entre o **lóbulo** de cada orelha. O modelo sugere a
  orelha (ou o olho, se a orelha não aparecer), que fica acima do lóbulo; o app pede para arrastar cada ponto até o lóbulo.
- **Cabeça em relação aos ombros (retirada em 27/12/2026).** Tinha os quatro pontos (lóbulos e margem superior dos ombros) e três
  números: o ângulo entre a reta dos lóbulos e a reta dos ombros e os dois ângulos, para fora, entre a linha da cabeça e cada ombro
  (90° menos e 90° mais o primeiro; somavam 180°). O Rafael pediu para avaliar se valia ficar, e a resposta foi tirar: era o mesmo
  número escrito de três jeitos, com os mesmos pontos que já dão a inclinação da cabeça e a linha dos ombros; com os ombros nivelados
  repetia a inclinação da cabeça; e a referência "cabeça centrada e paralela aos ombros" prometia mais do que o ângulo mede (ele não
  muda quando a cabeça desliza para o lado). Não achei corte publicado para esses ângulos, e Ferreira 2011
  ([DOI](https://doi.org/10.1016/j.jmpt.2011.05.018)) viu alguma inclinação da cabeça em 88% de 115 adultos jovens: assimetria pequena
  é o padrão. O laudo por regiões nunca usou essa medida (usa a inclinação da cabeça pela horizontal). As avaliações antigas seguem
  guardadas, mas esses resultados não aparecem mais (detalhe em `analise-angular-medidas.md`, §8).
- **Marcador de versão:** cada nota nova grava `versao_pontos: 3` em `dados_extras` (1 = notas sem o campo; 2 = ombros e
  pelve pela margem/crista; 3 = cabeça pelo lóbulo). Ao comparar sessões de versões diferentes, o app avisa, medida por
  medida, que a referência mudou e que a diferença pode não refletir mudança real. O aviso só aparece quando as duas
  avaliações têm a medida e a mudança dela fica entre as duas versões.

## Onde o exame fica guardado (decisão do Rafael, 14/12/2026)

- **Exames do cliente, não avaliação.** O laudo postural fica no prontuário e na lista de exames do cliente (cartão
  "Avaliação postural"), separado dos exames presenciais. Ele **não** entra na avaliação presencial nem nos planos
  gerados por IA por conta própria.
- **Fotos numa pasta privada do app** (bucket `exames-clientes`, caminho `{paciente}/postural/{sessão}/{posição}.jpg`).
  Quem abre: o profissional responsável pelo cliente e os profissionais da clínica que o atendem (recepção e admin que
  não atende, não). O cliente abre só as fotos de um laudo já liberado, e só das posições com achado liberado.
- **Levar para a avaliação, achado por achado.** Em cada achado confirmado há o botão "Levar para a avaliação". Ele
  acrescenta uma linha na seção "Achados de exames" da avaliação presencial mais recente, marcada como vinda da avaliação
  postural por foto. A partir daí, como qualquer texto da avaliação, ela pode entrar nos planos. Só quem fez a avaliação
  pode acrescentar nela. Se não há avaliação presencial, o app avisa.
