# Cartão de cuidado e "Clientes que sumiram"

Duas telas que andam juntas: o **cartão de cuidado** (app do cliente) dá um motivo para o cliente voltar todo mês, e
**Clientes que sumiram** (app do profissional) mostra quem parou de vir e deixa chamar de volta com um clique.

O desenho aprovado está no Artifact "Cartão de cuidado e Clientes que sumiram" (privado do Rafael).

## Cartão de cuidado

Rota do cliente: `/paciente/cartao` (atalho na aba Jornada do painel do cliente). Aparece para todos os clientes, free e premium.

### Como o cartão é calculado

Nada é gravado por tela. A função `cartao_cuidado(p_paciente_id)` (banco) calcula tudo na hora com o que o app já guarda, então
o cliente não tem como "se dar" carimbo, e o histórico antigo já conta desde o primeiro dia.

| Carimbo | Vale quando | De onde vem |
|---|---|---|
| Sessão | sessão concluída (um por dia) | `agendamentos` com status `concluido` + `controle_sessoes` com status `realizada` (mesmo dia conta uma vez) |
| Check-in | cada check-in semanal respondido | `checkins_semanais` (dia em que foi respondido) |
| Treino | cada semana em que marcou treino feito | `plano_ia_treino_feito` (uma vez por semana, no primeiro dia) |
| MyID | cada MyID refeito (não o primeiro) | `avaliacoes_identidade` com nota, que tem uma anterior |

- Meta do mês: **6 carimbos** (`_cartao_meta()`). O cartão guarda no máximo 6 por mês; os primeiros do mês aparecem.
- Só entram fatos até hoje (dia de São Paulo). Sessão marcada para o futuro não vale.
- **Sequência** = meses completos seguidos. Conta até o mês passado, e o mês atual entra assim que fecha os 6. Mês incompleto
  (que não é o atual) quebra a sequência.
- **Pausa**: o cliente pausa no cartão. Mês com **10 dias ou mais** de pausa (`_cartao_dias_de_pausa()`) não conta e não quebra a sequência.
- **Marcas da sequência** (meses seguidos): 1, 3, 6, 9 e 12 meses (`_cartao_niveis()`, chaves bronze a diamante no banco). Elas
  liberam os benefícios e as regras de bônus "chegar a N meses seguidos". Na tela, **não** têm o nome Bronze/Prata: aparecem como
  "3 meses seguidos", para não se misturar com a classificação (abaixo).
- **Classificação** (todo cliente tem uma): vem dos **pontos**, não dos meses. Início 0, Bronze 1 a 9, Prata 10 a 19, Ouro 20 a 39,
  Platina 40 a 59, Diamante 60 ou mais (`_cartao_classificacoes()`, migração `20261225110000_classificacao_do_cartao.sql`).
  Como os pontos só crescem, **a classificação nunca cai**. A sequência pode quebrar; a classificação, não.
- **O cliente vê os próprios pontos e a própria classificação** (e quanto falta para a próxima). Nunca vê pontos nem posição de outro
  cliente, nem ranking.

### Onde mudar o quê

| Quero mudar | Onde |
|---|---|
| Meta de carimbos, dias de pausa, marcas da sequência (meses) | migração `20261223170000_cartao_de_cuidado.sql` (nova migração que recria a função) |
| Cortes de pontos da classificação (0, 1, 10, 20, 40, 60) | nova migração que recria `_cartao_classificacoes()` (modelo: `20261225110000_classificacao_do_cartao.sql`); o teste `migracaoClassificacaoDoCartao.test.ts` confere o código |
| Textos, nomes da classificação, lista de benefícios | `src/lib/cartaoCuidado.ts` |
| Tela | `src/pages/paciente/PacienteCartao.tsx` e `src/components/paciente/CartaoDeCuidadoAtalho.tsx` |

### Benefícios

Os três benefícios do desenho são **promessas feitas ao cliente**; o app só mostra "Liberado" quando a sequência chega à marca
e **não entrega nada sozinho**. Quem manda é a **sequência de meses**, não a classificação por pontos. A entrega é combinada com a equipe:

- 3 meses seguidos: relatório de evolução do mês
- 6 meses seguidos: prioridade para escolher horário
- 9 meses seguidos: reavaliação completa incluída

#### Entregar o relatório de evolução (pelo WhatsApp)

Só o relatório tem botão próprio: **"Entregar relatório"** (no perfil do cliente e em "Benefícios para entregar"), em
`src/components/cartao/EntregarRelatorio.tsx`; regras e textos em `src/lib/relatorioDeEvolucao.ts`. Decisão do Rafael: o PDF vai
**só no WhatsApp do cliente**, anexado; **não fica guardado no app do cliente** e o app dele não mostra nada novo. Não há tabela
nem função nova no banco: o registro de entrega é o mesmo `marcar_beneficio_entregue`.

- A janela monta o PDF na hora (`gerarArquivoPDFEvolucao`, o mesmo "Relatório de Evolução" do MyID, com a marca da clínica) a partir
  de `evolucao_paciente`, deixa **ver o PDF inteiro**, e mostra o WhatsApp do cadastro e a mensagem (editável).
- **Precisa de pelo menos 2 avaliações do MyID.** Com menos, o botão fica travado e só dá para "marcar como entregue" (entrega em papel, por exemplo).
- Enviar: o PDF sobe no bucket privado `documentos-enviados` (`<usuário>/pdfs/…`, link assinado de 90 dias) e vai pela função
  `send-whatsapp` como documento, com a mensagem de legenda. **Só depois do envio aceito** o cartão marca "Entregue" (data e nome de
  quem entregou). Se o envio falhar, nada é marcado e a janela oferece "Abrir no WhatsApp do cliente" (`wa.me`, a equipe toca em
  enviar) e "Baixar o PDF"; nesse caminho a equipe marca a entrega depois, por "Só marcar como entregue".
- A mensagem **não leva dado de saúde**, só o primeiro nome e o aviso de que o relatório está pronto. O arquivo se chama
  `Relatorio_de_evolucao_de_<mês>.pdf`, sem o nome do cliente.
- **Depois de entregue não há "Desfazer"** (o PDF já está com o cliente). O botão vira **"Reenviar no WhatsApp"**, que refaz o PDF
  com os dados de hoje e manda de novo sem mexer no registro do cartão.
- Se o provedor do WhatsApp da clínica um dia for a API oficial da Meta, a mensagem fora da janela de 24 h precisaria de modelo
  aprovado; hoje a clínica usa Z-API (texto livre).
- O envio sai do WhatsApp de **quem entrega** (`config_clinica` de quem está logado), não do profissional do cliente.

O cartão em si não dá desconto. O desconto pequeno (no máximo 10% numa sessão, uma vez por mês) e os brindes vêm da troca de
**bônus** (ver `docs/bonus-do-cliente.md`), que o Rafael pediu depois. As regras dos conselhos profissionais sobre oferta de vantagem
continuam valendo: confirmar com advogado e contador antes de ligar o programa. O bônus pode ser testado primeiro com um grupo pequeno de clientes (**piloto**, escolhido pelo administrador): quem está fora
do piloto não vê a aba Bônus, mas o cartão, os pontos e a classificação seguem iguais para todos.

### Relação com o XP e as Recompensas

O cartão **não mexe** no sistema de XP (`xp_total`, `ganhar_xp`, `PacienteRecompensas`). São dois sistemas com
nomes parecidos (Bronze a Diamante): o do XP é o antigo e quase não é usado; a classificação do cartão é por pontos do cartão. Hoje o XP quase não é usado
(0 recompensas e 0 resgates em produção).

## Clientes que sumiram

Rota do profissional: `/clientes-que-sumiram` (link no painel "Quem precisa de atenção hoje", na tela Hoje).

### Quem aparece

Clientes **do próprio profissional** que estão ativos, sem vínculo encerrado, sem "alta", com pelo menos uma sessão feita,
cuja última sessão foi há **mais de 30 dias** e que **não têm sessão marcada**. "Sessão feita" é a mesma regra do painel Atenção
hoje (agendamento `concluido` ou `confirmado` que já passou, ou `controle_sessoes` `realizada`). A função é `clientes_sumidos()`.

A situação de cada cliente mostra o principal motivo para chamar: sessões do pacote a usar, sequência do cartão perdida
(2 meses ou mais, terminada nos últimos 6 meses), "pode ser alta" (mais de 90 dias) ou "sem retorno marcado".

### Alta

`dar_alta_cliente` guarda a alta em `clientes_alta` e tira o cliente da lista. **Não desativa nem apaga o cadastro.**
`desfazer_alta_cliente` volta o cliente para a lista (o botão "Desfazer" aparece logo depois da alta).

### Chamar de volta

1. A tela abre um passo de **confirmação** com a prévia da mensagem. Nada sai sem esse clique.
2. `chamar_clientes_de_volta(ids, texto)` confere de novo no servidor quem pode receber: cliente do profissional, na lista,
   com telefone, **sem mensagem enviada nos últimos 30 dias** (campanha ou reengajamento automático, em `agente_disparos`) e
   sem outra campanha de retorno em andamento. Cria uma campanha em `agente_broadcasts` (texto fixo, sem IA, só `{nome}`).
3. A tela chama a função `agente-broadcast`, que envia uma mensagem a cada 5 segundos pelo canal do app e registra na conversa
   do cliente. Se o envio não começa, a campanha é cancelada e a tela avisa que nada saiu.

O texto padrão é editável na tela (só vale a variável `{nome}`, de 1 a 1000 caracteres); a edição vale só até fechar a tela.

### Cuidados

- O "Chamar de volta" **envia mensagem real** para clientes. Por isso há confirmação e a trava de 30 dias no servidor.
- Existe também o "Reengajamento" automático (`agente-proativo`, 14/30/60 dias), desligado enquanto o motor de mensagens não
  está em modo real. A trava de 30 dias já considera os dois, para o cliente não receber duas mensagens parecidas.
- Os textos seguem a regra de `docs/lgpd-cuidado-interdisciplinar.md`: o serviço é interdisciplinar, então falam em "cliente" e "equipe".
  Usar a frequência de sessões para o cartão e para a lista pode pedir uma linha no termo de privacidade: **decisão do Rafael, texto jurídico não publicado**.

## O cartão visto pela equipe (app do profissional)

Rafael pediu para a **equipe ver como estão os cartões** dos clientes (clínica e profissionais precisam saber quem vem todo mês e
como está o crédito). O cartão em si **não dá crédito nem desconto**: o crédito é o pacote de sessões (ver `docs/cobranca-e-pacotes.md`) e o que o cliente
troca por brinde ou desconto são os bônus (ver `docs/bonus-do-cliente.md`).
Desenho aprovado: Artifact "Cartão da equipe e cobrança" (privado do Rafael). Migração: `20261224130000_cartao_para_a_equipe.sql`.

### Onde aparece

- **Perfil do cliente**: botão **"Cartão de cuidado"** (`BotaoDoCartao`), um ao lado da barra de resumo (sempre visível) e outro na
  grade de caixinhas. Ao clicar abre a **gaveta** (`GavetaDoCartao`): ao lado no computador, de baixo para cima no celular. A gaveta
  **busca o cartão de novo a cada abertura** e mostra "atualizado às HH:mm". Dentro: **classificação**, pontos e o caminho (Início a Diamante), carimbos do mês com
  a data de cada um, benefícios com "Marcar como entregue", últimos 12 meses e o pacote (`CartaoNoPerfil.tsx`, uma coluna só). Rodapé:
  "Ver todos os cartões" e "Fechar". O bloco que ficava no meio da Visão Geral saiu.
- **Página "Cartões dos clientes"** (`/cartoes-dos-clientes`): quadros "Clientes em cada classificação" (Início a Diamante, "a partir de N pontos"), resumo do mês, filtros,
  "Ordenar por", tabela com **Pontos**, pacote e situação, e "Benefícios para entregar". "Ver cartão" abre a mesma gaveta, sem sair
  da página. A chave **Lista / Ranking de pontos** (`?visao=ranking`) troca a tabela pelo ranking.
- Entradas da página: item **"Cartões"** no menu (some para a recepção), busca global, menu "Mais ações" de Pacientes e cartão em
  Minha Clínica (administrador).

### Pontos e ranking (só a equipe vê)

- **1 carimbo do cartão = 1 ponto**, no máximo **6 por mês**, somados desde o primeiro mês do cliente (conta o histórico todo).
  Calculado no servidor por `_cartao_pontos(paciente)` (migração `20261224140000_pontos_do_cartao.sql`), sempre a partir dos mesmos
  carimbos do cartão: ninguém marca à mão. **Não é o XP do app** (`ganhar_xp`) e não tem relação com ele.
- **O cliente vê só os próprios pontos e a própria classificação**; nunca os de outro cliente nem a posição no ranking
  (`cartao_cuidado` devolve `pontos`, `classificacao`, `proxima_classificacao`, `pontos_para_proxima` e a escada). O ranking e a lista
  continuam sendo só da equipe (regra de "Quem vê", abaixo).
- Ordens da lista: pontos (padrão), meses seguidos, carimbos do mês e nome; o rodapé diz qual está valendo. O ranking mostra
  pontos no total, meses seguidos ou carimbos do mês, com filtro por profissional e "Mostrar mais 20".
- "Mais constantes" (maiores sequências, com quantos meses faltam para o próximo benefício) e "Quase lá" (menos pontos para a próxima
  classificação) listam até 3 nomes cada. "Mais constantes" deixa de fora cartões em pausa e quem não tem sequência; "Quase lá" deixa
  de fora quem ainda está no Início e quem já está na classificação mais alta. Textos e contas em `src/lib/cartaoDaEquipe.ts` (`maisConstantes`, `quaseLa`).
- O resumo "Pontos dos meus clientes" / "Pontos da clínica" soma os pontos da lista que está na tela (até 500 clientes).

### Quem vê (regra do servidor, `_cartao_acesso_equipe`)

- O **profissional responsável** pelo cliente (`terapeuta_id`), com vínculo ativo.
- O **administrador da clínica**, para os clientes de outro profissional, **só depois que o cliente aceitou o termo atual**
  (`termo_lgpd_atual_aceito`). Para os próprios clientes dele vale a primeira regra.
- **Colegas e recepção não veem** o cartão. A tela mostra uma nota curta (código 42501 do servidor).
- A lista "Clínica toda" (`cartoes_dos_clientes('clinica')`) é só do administrador. Exclui inativos, vínculo encerrado e clientes de alta,
  e corta em **500 clientes** (por nome), avisando na tela (`truncado`).

> **Texto jurídico:** ampliar a visão do cartão para a equipe pode pedir uma linha na Política de Privacidade. **Não foi publicada**;
> depende do OK do Rafael (regra do `CLAUDE.md`).

### Regras novas

- **Pode perder a sequência**: a sequência está viva (pelo menos 1 mês seguido), o mês não está completo nem em pausa e **faltam
  mais carimbos do que metade dos dias que restam** no mês (`_cartao_situacao`). Quem ainda não tem sequência fica "Começando".
- **Benefício entregue vale por mês**: um registro por cliente, benefício e mês (`cartao_beneficios_entregues`). Só o mês atual pode
  ser marcado ou desfeito, e só se a sequência libera o benefício. Quem entregou e quando fica registrado. O relatório de evolução
  é entregue pela janela "Entregar relatório" (acima), que marca por esta mesma função depois do envio.
- **Pacote**: em dia, acabando (1 ou 2 restantes), vencido, convênio (`convenio_id` ou sessões recentes de convênio) ou sem pacote.
  O filtro "Pacote acabando" da página inclui também o vencido.
- Os números (marcas da sequência e benefícios) moram nas funções `_cartao_niveis()` e `_cartao_beneficios()` **e** em
  `src/lib/cartaoCuidado.ts`; os testes `migracaoCartaoDaEquipe.test.ts` e `migracaoClassificacaoDoCartao.test.ts` falham se os dois
  lados ficarem diferentes (inclusive os cortes de pontos).

### Testes

- Banco: `42_cartao_para_a_equipe.test.sql`, `43_pontos_do_cartao.test.sql` (pontos: teto de 6 por mês, soma do histórico, quem vê,
  cliente com os próprios pontos) e `46_classificacao_do_cartao.test.sql` (escada, limites, quem vê, anônimo e colega negados). O teste `13_clinica_prontuario_compartilhado.test.sql` confere que a tabela de entregas é fechada.
- Front: `src/test/cartaoDaEquipeLib.test.ts`, `cartaoDaEquipeTelas.test.tsx`, `cartaoPontosEntradas.test.tsx` (menu e perfil),
  `migracaoCartaoDaEquipe.test.ts`, `migracaoPontosDoCartao.test.ts`, `migracaoClassificacaoDoCartao.test.ts` e
  `hojeCartoesDeCuidado.test.tsx` (cartão na tela Hoje).

### Como desfazer

O cabeçalho da migração traz os `drop`s (e manda voltar `cartao_cuidado` para a versão de `20261223170000`). No front, tirar a rota,
o botão do perfil e as entradas. Para tirar só os pontos: a migração `20261224140000` traz como voltar as duas funções da equipe e
apagar `_cartao_pontos`; no front, sai a coluna, o resumo e a chave Lista / Ranking. Para tirar só a classificação: o cabeçalho de
`20261225110000` diz como voltar as três funções e apagar as duas novas; no front, volta o selo de nível.

### Cartão "Cartões de cuidado" na tela Hoje

Cartão azul largo abaixo de Agenda e Zap & CRM (`src/components/hoje/CartoesDeCuidadoNaHoje.tsx`). Abre `/cartoes-dos-clientes`.
O selo dourado mostra as **trocas de bônus esperando** (o mesmo número do menu, `useTrocasPendentes`) e some quando é zero.
A recepção não vê os cartões dos clientes: no mesmo lugar o cartão vira **"Trocas de bônus"** e abre `/trocas-de-bonus` (mesma regra
do menu, `ocultoParaRecepcao` / `soParaRecepcao`).

## Testes

- Banco: `supabase/tests/database/39_cartao_de_cuidado.test.sql` e `40_clientes_que_sumiram.test.sql` (rodam com `supabase/ensaios/rls/rodar.sh`).
  O teste do cartão fixa o "hoje" trocando a função `_cartao_hoje()` dentro da transação.
- Front: `src/test/cartaoCuidado.test.ts`, `pacienteCartao.test.tsx`, `clientesSumidos.test.ts`, `clientesSumidosPagina.test.tsx` (e os do cartão da equipe, acima).

## Como desfazer

Cada migração tem o `drop` no cabeçalho. No front, basta tirar a rota e o atalho. Não há dado novo que o cliente digite.
