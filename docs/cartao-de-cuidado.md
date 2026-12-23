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
- **Níveis** pela sequência: Bronze 1, Prata 3, Ouro 6, Platina 9, Diamante 12 meses. Ficam na função `cartao_cuidado`.
- Quem ainda não tem sequência fica "sem nível ainda".

### Onde mudar o quê

| Quero mudar | Onde |
|---|---|
| Meta de carimbos, dias de pausa, níveis | migração `20261223170000_cartao_de_cuidado.sql` (nova migração que recria a função) |
| Textos, nomes dos níveis, lista de benefícios | `src/lib/cartaoCuidado.ts` |
| Tela | `src/pages/paciente/PacienteCartao.tsx` e `src/components/paciente/CartaoDeCuidadoAtalho.tsx` |

### Benefícios

Os três benefícios do desenho são **promessas feitas ao cliente**; o app só mostra "Liberado" quando o nível é alcançado e
**não entrega nada sozinho**. A entrega é combinada com a equipe:

- Prata: relatório de evolução do mês
- Ouro: prioridade para escolher horário
- Platina: reavaliação completa incluída

Não há desconto em dinheiro de propósito (regras dos conselhos profissionais sobre oferta de vantagem; confirmar com advogado antes).

### Relação com o XP e as Recompensas

O cartão **não mexe** no sistema de XP (`xp_total`, `ganhar_xp`, `PacienteRecompensas`). São dois sistemas de nível com
nomes parecidos (Bronze a Diamante): o do XP é por pontos; o do cartão é por meses seguidos. Hoje o XP quase não é usado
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

## Testes

- Banco: `supabase/tests/database/39_cartao_de_cuidado.test.sql` e `40_clientes_que_sumiram.test.sql` (rodam com `supabase/ensaios/rls/rodar.sh`).
  O teste do cartão fixa o "hoje" trocando a função `_cartao_hoje()` dentro da transação.
- Front: `src/test/cartaoCuidado.test.ts`, `pacienteCartao.test.tsx`, `clientesSumidos.test.ts`, `clientesSumidosPagina.test.tsx`.

## Como desfazer

Cada migração tem o `drop` no cabeçalho. No front, basta tirar a rota e o atalho. Não há dado novo que o cliente digite.
