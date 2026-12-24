# Bônus do cliente (etapa 1)

O cliente que paga, vem e não falta ganha **bônus**. Troca por café, desconto pequeno, sessão de fidelidade, aula de pilates, fisioterapia
ou musculação. Pedido do Rafael: "quando o cliente paga e usa os pontos de forma correta, não faltando… ele ganha os nossos bônus".

Desenho aprovado: Artifact "Bônus do cliente" (privado do Rafael). Migração: `20261224150000_bonus_do_cliente.sql`.
Teste de banco: `supabase/tests/database/44_bonus_do_cliente.test.sql`.

## Bônus não é XP e não é carimbo

| | Para que serve | Pode gastar? |
|---|---|---|
| Carimbo | cartão de cuidado: meta de 6 por mês, sequência, nível | não |
| XP / pontos | ranking e jornada (`docs/fluxo-cliente-e-tiers.md` fala em "moeda única XP") | não |
| **Bônus** | moeda que o cliente **gasta** no catálogo da clínica | sim, com validade |

`docs/fluxo-cliente-e-tiers.md` não foi editado (o fluxo do cliente só muda por decisão do Rafael). O bônus convive com o XP: o XP
continua sendo só reconhecimento; o bônus é o que se troca. **Decidir depois**: manter as duas moedas ou unir.

## Como o cliente ganha

Nada é "marcado". O servidor calcula de fatos que o app já guarda e grava **uma vez só** (chave única por fato).

| Regra | Valor de exemplo | Fato |
|---|---|---|
| Carimbo | +5 por carimbo | cada carimbo do cartão (até a meta do mês) |
| Mês completo | +20 | mês que fecha a meta de carimbos |
| Mês sem faltar | +15 | mês encerrado com sessão feita e nenhuma falta |
| Pagamento em dia | +5 por dia com pagamento, até 8 por mês | sessão paga em `controle_sessoes` ou venda confirmada |
| Nível novo | Bronze 50 · Prata 100 · Ouro 200 · Platina 300 · Diamante 500 | primeira vez que chega ao nível |

- O valor da regra é gravado no lançamento na hora: mudar a regra não mexe no que o cliente já ganhou.
- **Teto mensal** (exemplo 200) vale para ganhos recorrentes. Nível e ajuste manual ficam fora do teto.
- O programa **nasce desligado**. Só conta o que acontece **a partir de `desde`** (dia em que o administrador liga). Cada vez que liga
  de novo, `desde` recomeça. Ninguém ganha retroativo.
- Carimbo inclui os que o cliente registra sozinho (check-in, treino, MyID refeito). Isso é limitado a 6 × 5 = 30 por mês pelo teto
  da meta; o pagamento só conta quando o profissional registra o pagamento como pago.

## Saldo, validade e troca

- Lançamentos nunca são apagados (livro-razão `bonus_lancamentos`). Ganho vira **lote** com validade (exemplo 12 meses). Troca gasta
  primeiro o lote que vence antes.
- **Pedido de troca**: o cliente escolhe o item, os bônus ficam **reservados**, aparece um código de 4 caracteres que vale 7 dias.
- A equipe confere o código e marca **Entregue** (a retirada fica definitiva) ou **Recusar** (com motivo opcional).
- **Cancelado, recusado ou vencido** anula a retirada: os bônus voltam aos **mesmos lotes**, sem validade nova (se o lote já venceu
  nesse meio-tempo, esse pedaço se perde).
- O pedido só vale se o item está ativo, o cliente tem saldo, não passou do limite do item (ex.: 1 por mês) e tem no máximo 5
  pedidos abertos. O desconto de um item nunca passa do "desconto máximo" das regras gerais.
- Rotina diária (`bonus_rotina_diaria`, pg_cron às 06:41 UTC) vence pedidos e sincroniza os ganhos de quem tem programa ligado.

## Quem vê e quem faz o quê

| Quem | O que faz |
|---|---|
| Cliente | vê saldo, vencimento, como ganhar, catálogo, extrato; pede e cancela troca (aba **Bônus** do cartão, `?aba=bonus`) |
| Profissional responsável | vê saldo e extrato do cliente na gaveta do cartão; entrega ou recusa trocas; ajusta bônus (com motivo) |
| Administrador da clínica (ou profissional sem clínica) | tudo isso **e** define regras, valor do bônus, catálogo e liga/desliga o programa em **Configurações › Bônus do cliente** |
| Recepção | só a página **Trocas de bônus** (nome do cliente, item, código, prazo): entrega ou recusa. Não vê saldo nem custo. |

Nenhuma tabela é aberta ao app. Tudo passa por funções (RPC) que conferem quem pergunta.

### Funções
- Cliente: `bonus_do_cliente`, `bonus_extrato_do_cliente`, `bonus_pedir_troca`, `bonus_cancelar_troca`
- Equipe: `bonus_do_cliente_da_equipe`, `bonus_ajustar`, `bonus_trocas_contagem`, `bonus_trocas_da_equipe`, `bonus_entregar_troca`, `bonus_recusar_troca`
- Administrador: `bonus_programa_obter` (cria o programa desligado na primeira vez), `bonus_programa_salvar`, `bonus_item_salvar`

### Telas
- Cliente: `src/components/paciente/BonusDoCliente.tsx` (+ `BonusTrocar`, `BonusExtrato`, `TrocaPedida`), aba dentro de `PacienteCartao`.
- Equipe: terceira visão **Trocas e bônus** em Cartões dos clientes (`src/components/cartao/TrocasDeBonus.tsx`), página `/trocas-de-bonus`
  para a recepção, bloco **Bônus** na gaveta do cartão (`BonusNaGaveta.tsx`), contador dourado no menu.
- Administrador: `src/pages/ConfiguracoesBonus.tsx` (`/configuracoes/bonus`).

## Pontos para decidir (Rafael)

1. **Texto jurídico / LGPD**: nenhuma política ou termo foi alterado. A equipe e os profissionais que cuidam do cliente veem saldo e
   extrato; isso precisa do OK do Rafael antes de publicar texto.
2. **Aspecto fiscal e dos conselhos**: bônus que vira desconto ou sessão grátis pode ter regra própria. Confirmar com contador e advogado.
3. **Free x premium**: nesta etapa todo cliente do programa ganha. Falta decidir se o bônus é só do premium.
4. **Ligar o programa**: só o administrador liga. Antes, revisar os valores de exemplo e o custo estimado (1 bônus ≈ R$ 0,20).
5. **Etapa 2**: convidar amigos e familiares (indicação). Fora desta entrega.
