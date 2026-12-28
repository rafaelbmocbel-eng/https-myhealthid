# Cobrança ao concluir a sessão e avisos de pacote

Três telas que dão visibilidade ao **crédito de sessões** (pacote) e à **cobrança** de cada sessão:

- **Ao marcar "Atendido"** na agenda (profissional): quando a sessão não tem pacote, venda nem convênio, aparece "Como foi a cobrança?".
- **Pacotes e cobranças** (tela Hoje): pacote acabando, pacote vencido com sobra e sessão sem cobrança.
- **Meu pacote de sessões** (app do cliente): saldo do próprio pacote e botão "Quero renovar".

O desenho aprovado está no Artifact "Cartão da equipe e cobrança" (privado do Rafael). Rafael pediu isso porque o cliente podia dizer
que "tinha crédito" sem ter: o **crédito de verdade é o pacote de sessões**, ligado ao profissional que vendeu. O cartão de cuidado
**não dá sessão grátis nem desconto**.

Tudo vive na migração `supabase/migrations/20261224120000_cobranca_ao_concluir_e_avisos_de_pacote.sql` (o `drop` para reverter está no cabeçalho).

## Quando uma sessão está "sem cobrança"

Sessão concluída, de cliente cadastrado, que **não tem**: valor cobrado, pagamento ou isenção ou convênio registrados na sessão,
venda ligada a ela (ou ao mesmo cliente no mesmo dia), nem pacote que mudou depois da sessão. Uma definição só, em
`_sessao_coberta_por()` e `_sessoes_sem_cobranca()`, usada pela tela e pela lista.

**Só conta a partir de 25/12/2026** (`_cobranca_desde()`). As sessões antigas não têm cobrança registrada no app, e acusar todas só
faria barulho. O relatório "Atendidos sem venda" do administrador continua olhando qualquer período e agora reconhece a cobrança
registrada por esta tela.

## Como a cobrança é registrada (`registrar_cobranca_sessao`)

| Escolha na tela | O que grava |
|---|---|
| Sessão avulsa | valor, forma de pagamento (Pix, cartão, dinheiro) e "pago" na sessão |
| Vender pacote | cria o pacote (nome, total de sessões, **validade padrão de 6 meses**) e a venda juntos, e já usa a sessão de hoje |
| Convênio | marca a sessão como convênio (e o nome do plano, se digitado) |
| Sem cobrança | só com motivo: avaliação gratuita, cortesia ou reposição; grava isenção |

- "Salvar como valor padrão" guarda os valores do profissional em `precos_atendimento` (tela abre já preenchida da próxima vez).
  **Não existe tabela de preços definida pelo administrador**; cada profissional tem os seus.
- A trava financeira de `controle_sessoes` (só o administrador mexe em valores) deixa passar apenas esta função, por uma variável
  que vale só dentro da transação (`app.cobranca_registrada`). Profissional ou recepção que não é dono da clínica **registra
  só por esta função e uma vez por sessão**.
- "Atendido" em lote (marcar vários de uma vez) **não abre a pergunta**: a sessão aparece depois em "Pacotes e cobranças".

## Pacotes e cobranças (tela Hoje)

`pacotes_e_cobrancas()` devolve três tipos de aviso:

- **Acabando**: pacote ativo com 1 ou 2 sessões restantes.
- **Vencido**: validade passada e ainda sobram sessões.
- **Sem cobrança**: ver acima.

O profissional vê os clientes **dele**. Administrador e recepção veem a **clínica toda** (é dado administrativo, não clínico).
"Dispensar" (`dispensar_aviso_pacote`) tira o aviso da lista de quem dispensou. "Oferecer renovação" e "Vender o pacote agora" abrem o
financeiro do perfil do cliente (`?abrir=financeiro`).

## Meu pacote (app do cliente)

`meu_pacote()` mostra nome, saldo, validade e quem vendeu. "Quero renovar" chama `pedir_renovacao_pacote()`, que **só avisa o
profissional** (notificação) e não cobra nada.

## Onde o dinheiro da sessão aparece (Caixa do dia e Agenda da clínica)

Migração `supabase/migrations/20261228130000_caixa_do_dia_com_as_sessoes_cobradas.sql` (o jeito de reverter está no cabeçalho).
Antes dela, a sessão avulsa paga na hora ficava só na própria sessão: a **Caixa do dia** lia apenas as vendas e a **Agenda da clínica**
seguia dizendo "Sem venda" com o botão "Receber", o que convidava a cobrar o mesmo atendimento duas vezes.

- **Caixa do dia** (administrador e recepção): a sessão avulsa cobrada na hora entra na lista, em **Recebido hoje** e nos valores por
  forma de pagamento, junto com as vendas e da mais nova para a mais antiga. Uma linha pequena diz de onde veio ("1 venda + 3 sessões");
  ela só aparece quando há sessão. **Ficam de fora**: convênio, "sem cobrança", sessão de pacote (o dinheiro está na venda do pacote),
  valor ainda "a receber" e valor zero. **A receber** continua só de vendas.
- **O dia é o de Brasília** e conta pelo momento em que o dinheiro entrou (`data_recebimento`), não pelo dia da sessão. Se a sessão era de
  outro dia (cobrada depois, em **Financeiro › A receber**), a linha acrescenta "sessão de dd/MM".
- A linha da sessão diz "Sessão avulsa · forma · hora · com <profissional>", tem o selo **Pago** e a etiqueta da nota (só o administrador).
  **Não tem número de venda, nem "Confirmar", nem "Cancelar"**: cancelar a cobrança de uma sessão, com motivo, **não foi feito** (próxima etapa).
- **Quem vê o quê**: o administrador vê todas as sessões cobradas hoje na clínica; a recepção vê **só as que ela mesma registrou**; o
  profissional da clínica não usa o Caixa do dia. Por isso a tabela `sessoes_cobranca_registro` guarda quem registrou cada cobrança de
  sessão avulsa: só `registrar_cobranca_sessao` grava, e ninguém lê ou escreve nela pela API (RLS ligada, sem política e sem permissão).
  **Vale só daqui para frente**: as cobranças antigas não têm esse registro, então só o administrador as vê.
- **`caixa_sessoes_do_dia()`** (administrador ou recepção; outros recebem `so_administrador_ou_recepcao`) devolve até 500 linhas. A regra
  "esta sessão é dinheiro do caixa" é uma só, **`_sessao_no_caixa(controle_sessoes)`** (paga, valor maior que zero, não é convênio nem por
  `tipo_cliente` nem pela forma), usada pela lista, pela Agenda e pela trava.
- **Agenda da clínica**: `clinica_agenda` soma as sessões pagas do atendimento. O atendimento cobrado na hora passa a mostrar
  **"Pago R$ 180,00"** (como já fazia com vendas) e deixa de oferecer "Receber". A tela da Agenda não mudou: ela já lia `venda_total`.
- **Trava de cobrança dupla**: o banco recusa (`atendimento_ja_cobrado`, em `vendas_travas()`) criar uma venda ligada a um atendimento cuja
  sessão já está paga com valor e não é convênio. Convênio, "sem cobrança", sessão a receber e atendimento sem cobrança **não** travam
  (ainda não existe "desfazer a cobrança da sessão", então travar mais deixaria alguém sem saída). A mensagem em português está em
  `mensagemDeErro` (`src/lib/clinica/agendaClinica.ts`). A venda do **pacote** feita por `registrar_cobranca_sessao` passa, porque a
  sessão dela fica com valor zero.
- **Etiqueta da nota**: `notas_das_vendas` aceita também o id de uma sessão paga (a primeira coluna devolve o id pedido). O mês aberto ao
  tocar na etiqueta é o do recebimento, o mesmo que o controle de notas usa.
- **Se a lista das sessões falhar**, a tela mostra uma faixa âmbar ("Não consegui carregar as sessões cobradas hoje…", com **Tentar de
  novo**) e mantém as vendas, em vez de exibir um total menor como se estivesse certo.
- **Minhas vendas** (profissional e quem atende sozinho) tem a mesma lacuna: ainda mostra só vendas. **Não foi mexido** nesta etapa.

## Onde mudar o quê

| Quero mudar | Onde |
|---|---|
| Data de início das cobranças, validade padrão, "1 ou 2 sessões" | nova migração que recria as funções acima |
| Textos e montagem da lista | `src/lib/cobranca.ts` |
| O que entra no Caixa do dia, na Agenda e na trava de cobrança dupla | `_sessao_no_caixa()` numa nova migração (uma regra só para os três) |
| Somas, ordem, formas de pagamento e texto da linha da sessão no caixa | `src/lib/clinica/caixaDoDia.ts` |
| Leitura das sessões e a tela do caixa | `src/hooks/useSessoesDoCaixa.ts`, `src/components/clinica/CaixaDoDia.tsx`, `src/components/clinica/LinhaDaSessaoNoCaixa.tsx` |
| Telas | `src/components/cobranca/`, `src/components/hoje/PacotesECobrancas.tsx`, `src/components/paciente/MeuPacoteCard.tsx` |

## Pontos em aberto (decisão do Rafael)

- Tabela de preços definida pelo administrador (hoje cada profissional guarda o seu).
- Cancelar ou desfazer, com motivo, a cobrança de uma **sessão avulsa** (hoje o Caixa do dia só mostra) e mostrar essas sessões também em **Minhas vendas**.
- Reembolso e "trocar de plano" não estão definidos para pacote vendido por aqui. O controle das notas fiscais das cobranças pagas
  (anotar número, "não precisa", planilha da contabilidade) está em `docs/notas-fiscais-controle.md`.

## Testes

- Banco: `supabase/tests/database/41_cobranca_ao_concluir_e_avisos_de_pacote.test.sql` (fixa `_cobranca_desde()` dentro da transação).
- Front: `src/test/cobrancaLib.test.ts` e `src/test/cobrancaTelas.test.tsx`.
- Caixa do dia com as sessões: banco `supabase/tests/database/53_caixa_do_dia_com_as_sessoes_cobradas.test.sql`; front
  `src/test/caixaDoDiaRegras.test.ts` (somas, ordem, formas, textos), `src/test/caixaDoDiaSessoes.test.tsx` (tela: administrador,
  recepção, etiqueta da nota, aviso quando a lista falha) e `src/test/caixaDoDiaNotas.test.tsx` (vendas e etiqueta da nota).
