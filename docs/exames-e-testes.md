# Exames e testes em um lugar só (etapa 1)

Decisão do Rafael (27/12/2026). O desenho foi mostrado e aprovado antes de construir ("Pode construir a etapa 1").

**A ideia:** os exames e testes de um cliente (dinamometria, biofotogrametria, vídeo, bioimpedância, pisada...) ficam em **um lugar
só**, e o resultado de cada um **só vai para o laudo do cliente ou para o histórico clínico depois que o profissional confirma o que
pode ser usado**.

## O que o profissional faz

Perfil do cliente › aba **Avaliação** › cartão **Exames e testes** (`ExamesETestesCard`). Ele tomou o lugar dos cartões "Exames
presenciais" e "Exames posturais".

1. **Lista única**, do mais recente ao mais antigo: exames presenciais, análises em vídeo e avaliações por foto. Filtros por tipo e
   "Aguardando revisão" (com a contagem). Cada item mostra a situação:
   - **Aguardando sua revisão** — registrado, ainda sem decisão. O cliente não vê nada.
   - **No laudo do cliente** — há linhas confirmadas para o laudo.
   - **No histórico clínico** — há linhas que já entraram na avaliação do cliente.
   - **Histórico: falta levar** — confirmadas para o histórico, mas ainda sem avaliação para receber (ver abaixo).
   - **Só no seu registro** — revisado, nada saiu dele.
2. **Adicionar exame** abre uma folha com seis opções: Biofotogrametria, Vídeo, Dinamometria e Eletromiografia levam à ferramenta
   própria já com o cliente; Bioimpedância e Pisada/baropodometria abrem o formulário na própria tela (a bioimpedância também lê os
   números pela foto do aparelho). Um atalho pequeno cola o texto de um laudo de dinamometria ou eletromiografia feito em outro
   aparelho. **Radiografia/imagem e "Outro exame" não existem ainda (etapa 2).**
3. **Revisar e levar** (só quem registrou o exame): uma tela com uma linha por achado. Em cada linha: o botão **Pode usar**, o destino
   (**Laudo do cliente** e/ou **Histórico clínico**) e **Editar o texto** (o texto confirmado fica copiado; dá para voltar ao texto do
   exame). Um quadro mostra a conta ("2 linhas vão para o laudo do cliente...") e **Confirmar e levar** grava tudo. **Deixar para
   depois** fecha sem gravar. Se o exame foi recalculado depois da revisão, a linha avisa e oferece **Usar o texto atual**.
4. Um exame novo **nasce aguardando revisão**. Excluir um exame pede confirmação e só vale para quem o registrou. Exame de
   colega da equipe aparece para leitura, sem revisar nem excluir.
5. As avaliações **por foto** continuam com o fluxo próprio (laudo por região, arquivar, comparar). Na lista aparecem com a situação
   e abrem a tela que já existia.

### Levar para o histórico clínico

O histórico clínico recebe o achado como uma linha em **"Achados de exames"**, dentro da **avaliação presencial mais recente do mesmo
profissional** (`levarParaAvaliacao`). Só **acrescenta**: nunca reescreve a avaliação e uma linha igual não é repetida. Se o cliente
ainda não tem avaliação desse profissional, ou a mais recente é de outro, o app avisa e deixa a linha pendente ("Histórico: falta
levar"); na próxima confirmação ela tenta de novo. O texto que já entrou na avaliação não muda se a linha for editada depois.

## O que o cliente vê

Página **Exames** do app do cliente:

- **Resultados confirmados** (`ExamesConfirmadosDoCliente`): um cartão por exame ("Dinamometria · 14/12/2026 — 2 resultados confirmados
  pelo seu profissional"), o mais recente já aberto, cada linha com título e texto, e o aviso "Em caso de dor ou piora, fale com o seu
  profissional.". Só entram as linhas com **Pode usar + Laudo do cliente**.
- O **laudo postural** liberado (como já era) e os exames que o profissional **já tinha liberado inteiros antes** desta mudança
  (cartão "Exames presenciais", agora só leitura). Esses continuam visíveis "como estão" até o profissional revisar o exame.
- A frase fixa no rodapé: "Os exames aparecem aqui depois que o seu profissional confirmar o resultado."

O **espelho do portal** (perfil do cliente › aba Portal › "Exames presenciais") mostra ao profissional a mesma lista, calculada
pelas mesmas regras (`ExamesConfirmadosEspelho`). O passo "Exames presenciais" do Início do cliente fica feito quando existe exame liberado inteiro ou
resultado confirmado **do cadastro aberto**.

## Onde a regra mora: no banco

Migração `20261227120000_exames_revisao_do_profissional.sql` (teste de banco `48_exames_revisao_do_profissional.test.sql`):

- `exames_presenciais.revisao` (jsonb): `{ v, por, em, linhas: [ { chave, titulo, texto, original, usar, laudo, historico, levadoEm } ] }`.
  Para a análise em vídeo a revisão fica em `notas_prontuario.dados_extras.revisao`.
- O cliente lê direto da tabela só exame **sem revisão e com `visivel_paciente`** (os liberados antes). Exame **com revisão** só chega
  pela função `exames_liberados_do_cliente()`, que devolve **só título e texto das linhas com `usar` e `laudo` ligados**, nunca
  `dados`. Ela também junta as análises em vídeo revisadas (nome "Análise em vídeo").
- `visivel_paciente` passa a nascer **falso**. A chave que libera o exame inteiro ao cliente começa **desligada** nas duas telas que
  a têm: "Liberar o exame inteiro para o cliente agora" (Dinamometria) e "Mostrar ao cliente" (Eletromiografia). Ligada, o exame é
  liberado inteiro, como antes.
- As notas de análise angular (foto e vídeo) ficam só para a equipe; o cliente lê delas apenas o que foi confirmado. O download do
  próprio histórico do cliente (`meu_historico_clinico`) segue a mesma regra do portal.
- Só o autor muda o exame (política `exames_presenciais_terapeuta_all`); colegas da equipe só leem.

## O que não muda

- Os **planos de IA** (nutrição, treino, saúde) e a **triagem de segurança** continuam lendo o resultado **inteiro** (`dados` e
  `resumo`), com a chave de serviço. Fazer os planos lerem só o que foi confirmado é uma decisão futura.
- O vídeo em si **não é guardado**; só a análise dele.
- O fluxo de entrada do cliente (MyID → histórico clínico → contar o caso) e as regras de free e premium não mudam.

## Etapa 2 (não construída)

- **Radiografia e imagem** e **Outro exame**, com a foto guardada em área privada (jpeg/png/webp, até 10 MB).
- Decidir se os planos de IA passam a ler só o que foi confirmado.

## Onde está no código

- Regras puras (linhas do exame, revisão, selos, o que o cliente vê): `src/lib/examesHub.ts`.
- Profissional: `src/components/presencial/ExamesETestesCard.tsx`, `AdicionarExameFolha.tsx`, `RegistrarExameFolha.tsx`,
  `RevisarExame.tsx`, `examesVisual.tsx`; hooks `useExamesDoHub`, `useSalvarRevisaoDoExame`, `useExcluirExamePresencial`.
- Cliente: `src/pages/paciente/PacienteExames.tsx`, `src/components/paciente/ExamesConfirmados.tsx`,
  `src/components/presencial/ExamesPresenciaisCard.tsx` (só leitura), hook `useExamesLiberadosDoCliente`.
- Testes: `examesHub.test.ts`, `examesETestesCard.test.tsx`, `examesDoCliente.test.tsx`, `resumoClinicoInvalidacao.test.tsx` e o
  teste de banco 48.
