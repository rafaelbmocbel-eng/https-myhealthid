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

## Onde mudar o quê

| Quero mudar | Onde |
|---|---|
| Data de início das cobranças, validade padrão, "1 ou 2 sessões" | nova migração que recria as funções acima |
| Textos e montagem da lista | `src/lib/cobranca.ts` |
| Telas | `src/components/cobranca/`, `src/components/hoje/PacotesECobrancas.tsx`, `src/components/paciente/MeuPacoteCard.tsx` |

## Pontos em aberto (decisão do Rafael)

- Tabela de preços definida pelo administrador (hoje cada profissional guarda o seu).
- Reembolso e "trocar de plano" não estão definidos para pacote vendido por aqui. O controle das notas fiscais das cobranças pagas
  (anotar número, "não precisa", planilha da contabilidade) está em `docs/notas-fiscais-controle.md`.

## Testes

- Banco: `supabase/tests/database/41_cobranca_ao_concluir_e_avisos_de_pacote.test.sql` (fixa `_cobranca_desde()` dentro da transação).
- Front: `src/test/cobrancaLib.test.ts` e `src/test/cobrancaTelas.test.tsx`.
