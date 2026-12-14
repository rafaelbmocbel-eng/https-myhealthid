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
| Cabeça (anterior) | inclinação lateral | Ferreira 2011: assimetria pequena é normal; sem corte | ❌ critério da clínica |
| Ombros (anterior) | desnível dos acrômios | Ferreira 2011: 68% com ombro direito mais baixo; sem corte | ❌ critério da clínica |
| Pelve (anterior) | desnível das EIAS | Ferreira 2011: sem corte | ❌ critério da clínica |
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
angular. Cada posição mostra a foto com as marcações e, embaixo, cada região
com a classificação, as hipóteses, o teste físico para confirmar e a conduta
"se confirmar". O profissional marca Confirmado / Não confirmado, pode
reescrever o texto e escolhe o que vai para o cliente. A revisão fica numa nota
`laudo_postural` (uma por sessão, `referencia_id` = id da sessão). Ao liberar,
a nota guarda só o que foi confirmado e marcado (`dados_extras.liberado`).

Portal do cliente: a análise angular crua deixou de aparecer; o laudo só
aparece depois de liberado. A foto **não** vai para o cliente: hoje as fotos
ficam só na memória do aparelho do profissional e não são gravadas no
servidor. Mandar a foto ao cliente exige guardá-la, o que é decisão de LGPD do
Rafael.

## Decisões ainda pendentes do Rafael

1. Revisar o texto-padrão de causas, testes e condutas por região
   (`CATALOGO` em `src/lib/angular/laudoPostural.ts`).
2. Se a foto deve ir para o cliente (exige guardar a foto no servidor).
3. Se o laudo entra também no PDF da sessão.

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
- Kistner F et al., 2012 e 2013. Mochila e ângulo craniovertebral em crianças. *Work* — https://doi.org/10.3233/WOR-2012-1289 · *Pediatr Phys Ther* — https://doi.org/10.1097/PEP.0b013e31827ab2f7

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
