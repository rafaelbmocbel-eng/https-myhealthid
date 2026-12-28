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

## Onde o dinheiro da sessão aparece (Caixa do dia, Agenda da clínica e Minhas vendas)

Migrações `supabase/migrations/20261228130000_caixa_do_dia_com_as_sessoes_cobradas.sql` (Caixa e Agenda) e
`supabase/migrations/20261228140000_minhas_vendas_com_as_sessoes_cobradas.sql` (Minhas vendas); o jeito de reverter está no cabeçalho de cada uma.
Antes delas, a sessão avulsa paga na hora ficava só na própria sessão: a **Caixa do dia** lia apenas as vendas e a **Agenda da clínica**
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
- **Minhas vendas** (cada profissional e quem atende sozinho) mostra, na lista do mês, as sessões avulsas já pagas **do próprio profissional**,
  misturadas às vendas da mais nova para a mais antiga. Valem as mesmas escolhas do Caixa: convênio, "sem cobrança", sessão de pacote,
  "a receber" e valor zero ficam de fora (a regra é a mesma `_sessao_no_caixa()`), a linha é só para ver (selo **Pago**, sem número, sem
  "Confirmar", sem cancelar) e a etiqueta da nota aparece só para quem controla as notas.
  - **`minhas_sessoes_cobradas(p_inicio, p_fim)`** (qualquer pessoa logada; só devolve as sessões de `terapeuta_id = auth.uid()`, então a
    recepção e o cliente do portal recebem lista vazia) devolve até 1.000 linhas do período, da mais nova para a mais antiga. O período é de
    até 70 dias (a tela pede o mês escolhido e o anterior, para comparar) e conta pelo momento do recebimento (`data_recebimento`, ou o dia
    da sessão se faltar), o mesmo mês do controle de notas. Período vazio, invertido ou maior que 70 dias dá `periodo_invalido`; sem login, `sem_login`.
  - Cada linha diz se a cobrança foi **registrada por outra pessoa** (`sessoes_cobranca_registro.registrado_por` diferente do profissional,
    como a recepção ou o administrador). Nesse caso a tela escreve "Registrada por outra pessoa da equipe". Cobranças antigas, sem
    registro, aparecem sem essa frase.
  - **As contas do mês contam as sessões**: "Vendido no mês", "Recebido", "Vendas · ticket médio" (com a linha "2 vendas + 2 sessões", só quando
    há sessão), "Por serviço" (as sessões ficam sob **Sessão avulsa**) e a comparação com o mês passado. **A receber** continua só de vendas.
  - Cobrar de novo o mesmo atendimento já era recusado nos dois sentidos (`ja_registrada` e `atendimento_ja_cobrado`), então a lista não
    tem como mostrar o mesmo dinheiro duas vezes.
  - Se a lista das sessões falhar, a tela mostra a mesma faixa âmbar do Caixa ("Não consegui carregar as sessões cobradas deste mês…", com
    **Tentar de novo**) e mantém as vendas. Quem cobra uma sessão (`useRegistrarCobranca`) faz a tela buscar de novo.

## Onde mudar o quê

| Quero mudar | Onde |
|---|---|
| Data de início das cobranças, validade padrão, "1 ou 2 sessões" | nova migração que recria as funções acima |
| Textos e montagem da lista | `src/lib/cobranca.ts` |
| O que entra no Caixa do dia, na Agenda e na trava de cobrança dupla | `_sessao_no_caixa()` numa nova migração (uma regra só para os três) |
| Somas, ordem, formas de pagamento e texto da linha da sessão no caixa | `src/lib/clinica/caixaDoDia.ts` |
| Leitura das sessões e a tela do caixa | `src/hooks/useSessoesDoCaixa.ts`, `src/components/clinica/CaixaDoDia.tsx`, `src/components/clinica/LinhaDaSessaoNoCaixa.tsx` |
| A lista de sessões de Minhas vendas (período, quem vê, quem registrou) | `minhas_sessoes_cobradas()` numa nova migração |
| Como a sessão entra na lista e nas contas de Minhas vendas, texto da linha | `src/lib/vendas/sessoesNasVendas.ts` |
| Leitura das sessões e a tela de Minhas vendas | `src/hooks/useSessoesDasMinhasVendas.ts`, `src/pages/MinhasVendas.tsx`, `src/components/clinica/LinhaDaSessaoEmMinhasVendas.tsx` |
| Telas | `src/components/cobranca/`, `src/components/hoje/PacotesECobrancas.tsx`, `src/components/paciente/MeuPacoteCard.tsx` |

## Pontos em aberto (decisão do Rafael)

- Tabela de preços definida pelo administrador (hoje cada profissional guarda o seu).
- Cancelar ou desfazer, com motivo, a cobrança de uma **sessão avulsa** (hoje o Caixa do dia e Minhas vendas só mostram).
- Reembolso e "trocar de plano" não estão definidos para pacote vendido por aqui. O controle das notas fiscais das cobranças pagas
  (anotar número, "não precisa", planilha da contabilidade) está em `docs/notas-fiscais-controle.md`.

## Testes

- Banco: `supabase/tests/database/41_cobranca_ao_concluir_e_avisos_de_pacote.test.sql` (fixa `_cobranca_desde()` dentro da transação).
- Front: `src/test/cobrancaLib.test.ts` e `src/test/cobrancaTelas.test.tsx`.
- Caixa do dia com as sessões: banco `supabase/tests/database/53_caixa_do_dia_com_as_sessoes_cobradas.test.sql`; front
  `src/test/caixaDoDiaRegras.test.ts` (somas, ordem, formas, textos), `src/test/caixaDoDiaSessoes.test.tsx` (tela: administrador,
  recepção, etiqueta da nota, aviso quando a lista falha) e `src/test/caixaDoDiaNotas.test.tsx` (vendas e etiqueta da nota).
- Minhas vendas com as sessões: banco `supabase/tests/database/54_minhas_vendas_com_as_sessoes_cobradas.test.sql` (quem vê o quê, limites do
  período, ordem, teto, quem registrou, cobrança antiga sem a data de recebimento, cliente sem nome); front
  `src/test/sessoesNasMinhasVendas.test.ts` (regras puras), `src/test/minhasVendasSessoes.test.tsx` (tela: lista, totais, comparação, período
  pedido, buscar de novo ao confirmar ou criar uma venda, outra pessoa no mesmo aparelho, etiqueta da nota, aviso quando a lista falha),
  `src/test/minhasVendasNotas.test.tsx` e `src/test/cobrancaAtualizaOCaixa.test.tsx` (a tela busca de novo depois de cobrar).
