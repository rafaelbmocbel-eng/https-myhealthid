# Bônus do cliente (etapa 1)

O cliente que paga, vem e não falta ganha **bônus**. Troca por café, desconto pequeno, sessão de fidelidade, aula de pilates, fisioterapia
ou musculação. Pedido do Rafael: "quando o cliente paga e usa os pontos de forma correta, não faltando… ele ganha os nossos bônus".

Desenho aprovado: Artifact "Bônus do cliente" (privado do Rafael). Migração: `20261224150000_bonus_do_cliente.sql`.
Teste de banco: `supabase/tests/database/44_bonus_do_cliente.test.sql`.

## Bônus não é XP e não é carimbo

| | Para que serve | Pode gastar? |
|---|---|---|
| Carimbo | cartão de cuidado: meta de 6 por mês, sequência, classificação | não |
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
| Meses seguidos (antes "Nível novo") | 1 mês 50 · 3 meses 100 · 6 meses 200 · 9 meses 300 · 12 meses 500 | primeira vez que a sequência chega à marca (não depende da classificação por pontos) |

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
5. **Etapa 2** (convites): construída, veja a seção abaixo. Nasce desligada.
6. **Piloto** (testar com um grupo pequeno antes de abrir para todos): construído, veja a seção **Piloto do bônus** no fim deste arquivo.

---

# Etapa 2: convidar amigos e familiares

O cliente que já faz o cuidado convida pessoas do círculo dele por um **link pessoal**. Quando a pessoa convidada se cadastra e faz a
**primeira sessão**, quem convidou ganha bônus e a pessoa convidada também (boas-vindas). Pedido do Rafael: "gostei dele dar o bônus
como sessão para amigo" (presentear sessão é a **etapa 3**, ainda só em desenho).

Desenho aprovado: 4 telas (Convite do cliente 1 e 2, Convite da equipe, Convite regras). Migração: `20261225100000_bonus_convites.sql`.
Teste de banco: `supabase/tests/database/45_bonus_convites.test.sql`. Teste estático: `src/test/migracaoBonusConvites.test.ts`.

## Regras (valores de exemplo; quem define é o administrador)

| Regra | Exemplo | Observação |
|---|---|---|
| Quem convida um amigo / um familiar | +100 / +100 | valores separados; zero desliga |
| Quem é convidado (boas-vindas) | +50 | paga no dia da 1ª sessão e **não espera a fila do mês** |
| O bônus entra quando | sessão atendida | ou "atendida e paga" (cobrança registrada como paga) |
| Convites premiados por mês | 5 por cliente | o que passar fica **em fila** e é pago no mês seguinte, sem perder |
| O convite vale por | 60 dias | contados do cadastro; sem 1ª sessão nesse prazo, **vence** |
| Só convida quem já fez uma sessão | ligado | evita conta criada só para convidar |

- **Nasce desligado**: `bonus_programas.convites_ativo` é separado do liga/desliga do programa. Desligado, o link não vale, nada é
  gravado e a aba **Convidar** não aparece. O administrador liga em Configurações › Bônus do cliente (a tela pede confirmação).
- Convite e boas-vindas **não contam no teto mensal** dos ganhos recorrentes (como o nível). O valor é gravado no lançamento na hora.
- Cada pagamento é gravado **uma vez só** (chave `convite|<id>` e `boas_vindas|<id>` no livro-razão). Nada é apagado.
- Só paga se o **programa e os convites** estiverem ligados no momento do pagamento.

## O que o servidor confere (o cliente não consegue "marcar" nada)

O cadastro público passa pela Edge Function `register-patient`, que chama `bonus_convite_registrar_cadastro` (só a chave de serviço).
Ela **recusa em silêncio**: o cadastro acontece normalmente e quem convidou nunca fica sabendo. Não vale se for: a mesma pessoa
(e-mail ou conta iguais); telefone de quem convidou num convite de **amigo** (família divide telefone, então "familiar" pode); quem já
era cliente da mesma equipe (e-mail igual, ou telefone igual com nome parecido); quem já usou outro convite; equipe diferente; quem
convidou sem direito (programa ou convites desligados, vínculo encerrado, sem sessão feita quando o administrador exige).

O link público `/convite/:codigo` chama a Edge Function `convite-publico`. Devolve só: primeiro nome de quem convidou, o `slug` do
profissional e o bônus de boas-vindas. Código de 6 caracteres (alfabeto sem 0, 1, O, I, L). Código inválido ou sem direito devolve
`{valido:false}` com HTTP 200, sem dizer o motivo. **Ainda não há limite de tentativas** (só o tamanho do código protege).

O tipo (amigo ou familiar) vem do link (`?t=familiar`), escolhido por quem convida na folha **Enviar convite**.

## Quando o bônus sai

Não é instantâneo: o servidor apura quando **quem convidou abre o app**, quando **o convidado abre o app**, quando **a equipe abre
a aba Convites** e na **rotina diária** (`bonus_rotina_diaria`, 06:41 UTC; agora devolve também `convites`). Quem convidou trava a fila
inteira dele (lock 44, o mesmo do bônus); convidado, equipe e rotina só **tentam** a trava, sem esperar.

## Privacidade

- **Quem convidou vê**: o primeiro nome do convidado, **só se ele deixou** (caixa opcional no cadastro), o tipo, a situação, as datas
  e o próprio bônus. **Nunca** sobrenome, telefone, e-mail, respostas de saúde ou tratamento.
- **Profissionais que cuidam do cliente e administrador veem** o convite completo (nome, origem, situação, valores).
- **Recepção** vê quem convidou quem (para registrar indicação), mas **sem valores e sem custo**, e não abre a gaveta do cartão.
- Colega de outro profissional não acha quem indicou clientes de outro profissional.

## A equipe registra quem indicou

Para o cliente novo que veio por alguém e não usou o link: **Registrar quem indicou** (aba Convites, página da recepção e gaveta do
cartão). Só antes da 1ª sessão, com **motivo obrigatório**; fica guardado com o nome de quem registrou e conta no limite mensal de
quem indicou. **Cancelar convite** (aba Convites, só quem vê valores): só convite que ainda espera (aguardando ou em fila), com
motivo.

## Funções

- Cadastro público (só `service_role`): `bonus_convite_resolver`, `bonus_convite_registrar_cadastro`
- Cliente: `bonus_convites_do_cliente`
- Equipe: `bonus_convites_da_equipe`, `bonus_convite_da_equipe`, `bonus_convite_buscar`, `bonus_convite_registrar_indicacao`, `bonus_convite_cancelar`
- Administrador: `bonus_programa_salvar` (aceita os campos novos; `bonus_programa_obter` os devolve)

## Telas

- Cliente: aba **Convidar** do cartão (`?aba=convidar`, `ConvidarAmigos.tsx`), cartão "Convide quem você gosta" na aba Bônus e linha em
  "Como ganhar". Só aparece com convites ligados.
- Convidado: `/convite/:codigo` (`ConvitePublico.tsx`) reaproveita `CadastroCliente`, com o título "{Nome} convidou você".
- Equipe: quarta visão **Convites** em Cartões dos clientes (`ConvitesDosClientes.tsx`, `?visao=convites`), seção na página da
  recepção (`/trocas-de-bonus`), bloco na gaveta (`ConviteNaGaveta.tsx`) e `RegistrarIndicacao.tsx`.
- Administrador: seção **Convidar amigos e familiares** em `ConfiguracoesBonus.tsx`, com a conta de custo (convite que deu certo,
  10 clientes trazendo 1 pessoa, pior caso por cliente).

## Pontos para decidir (Rafael) antes de ligar

1. **Texto jurídico / LGPD**: a caixa opcional do cadastro ("Quero que {Nome} veja o meu primeiro nome na lista de convidados.
   (opcional)") e uma linha sobre convites na Política de Privacidade ainda **não têm OK**. O texto da caixa é provisório. Nenhuma
   política ou termo foi alterado.
2. **Aviso por WhatsApp** a quem convidou ("você ganhou 100 bônus pelo seu convite") **não foi construído**: hoje só extrato e lista.
   Depende de decidir o motor de mensagens e o aceite.
3. **Limite de tentativas** no link público.
4. **Aspecto fiscal e dos conselhos** (mesmo ponto da etapa 1), agora também para o bônus de indicação.
5. **Presentear sessão a um amigo** (etapa 3): já desenhada (4 telas mostradas ao Rafael), **não construída**. Fica para depois do teste do bônus e só começa com o OK dele.

---

# Piloto do bônus: testar com um grupo pequeno

Pedido do Rafael: antes de abrir o bônus para todos, ligar só para os clientes que ele escolher. Desenho aprovado (3 telas: regras,
perfil do cliente e app do cliente). Migração: `20261225150000_bonus_piloto.sql`. Teste de banco:
`supabase/tests/database/47_piloto_do_bonus.test.sql`. Nada vem ligado: o programa continua desligado até o administrador ligar.

## Como funciona

- **Quem participa** (Configurações › Bônus do cliente): "Todos os clientes" ou "Só os clientes do piloto". A chave é `so_piloto` em
  `bonus_programas` (padrão: desligada). Quem está fora do piloto **não vê a aba Bônus, não ganha, não troca e não aparece em ajuste**:
  para o servidor, o programa não existe para ele. Cartão, pontos e classificação seguem como hoje.
- **Quem está no piloto** fica na tabela `bonus_piloto_clientes` (fechada ao app, só funções). Só o **dono do programa** (administrador
  da clínica, ou profissional sem clínica) escolhe quem entra e quem sai; a lista só aceita clientes da equipe dele que já aceitaram o termo.
- **Sem contar o passado**: cada cliente começa a ganhar no dia em que entra (`desde`). Sessões, pagamentos e check-ins anteriores não
  geram bônus. Quem sai e volta recomeça no dia da volta.
- **Tirar do piloto guarda o saldo**: o servidor apura o que o cliente ganhou até aquele dia, marca `saiu_em` e para de contar. O saldo e o
  extrato ficam; se voltar, retoma de onde estava. **Desvio do desenho, de propósito:** com um pedido de troca esperando, o servidor
  recusa tirar (`troca_pendente`). Primeiro a equipe entrega ou recusa o pedido; senão o cliente ficaria com um código que ninguém honra.
- **Convites ficam desligados no piloto** (`bonus_programas_piloto_sem_convites`: não existe piloto com convites ligados). Primeiro se
  testa o bônus; os convites vêm depois.
- **Abrir para todos**: ao passar de piloto para "Todos os clientes", o servidor grava `aberto_a_todos_desde` (hoje). Quem estava no piloto
  mantém o que ganhou e a data de entrada; quem nunca esteve começa a contar a partir desse dia. Passar de "todos" para piloto, com o
  programa valendo, também pede confirmação na tela.

## Funções

- Administrador (dono do programa; os outros recebem `so_administrador`): `bonus_piloto_listar`, `bonus_piloto_buscar` (2 letras ou
  mais, no máximo 20, sem quem já está no piloto), `bonus_piloto_adicionar` (até 50 de uma vez), `bonus_piloto_tirar`.
- `bonus_programa_salvar` aceita `so_piloto` (recusa piloto com convites: `convites_so_sem_piloto`); `bonus_programa_obter` devolve
  `so_piloto`, `aberto_a_todos_desde` e `piloto_total`.
- `bonus_do_cliente_da_equipe` devolve `programa_ligado` e `piloto {modo, participa, desde, pode_gerir}` mesmo para quem está fora;
  `bonus_do_cliente` (cliente) devolve `piloto: true` quando o programa está em piloto.
- Internas (fechadas a anon/authenticated): `_bonus_programa_bruto` (o programa da clínica, sem olhar o piloto) e
  `_bonus_programa_do_paciente` (devolve vazio a quem não participa). Tudo que ganha, troca, ajusta ou convida passa por esta última.

## Telas

- Administrador: `ConfiguracoesBonus.tsx` com `PilotoDoBonus.tsx` (`QuemParticipa`, `ClientesDoPiloto`, `AdicionarAoPiloto`,
  `ComoOPilotoTermina`). Mostra 5 clientes e "ver todos". O interruptor dos convites fica desligado e travado enquanto vale o piloto.
- Perfil do cliente (gaveta do cartão): `BonusNaGaveta.tsx` mostra "No piloto desde dd/mm" e a chave **Participa do piloto** (só para o
  administrador). Quem está fora vê "Fora do piloto" com a explicação; com o programa desligado, nada aparece.
- App do cliente: aviso amarelo **Grupo de teste** no topo da aba Bônus ("Você está num grupo pequeno que testa o bônus. As regras
  podem mudar durante o teste."). Quem não está no piloto nem vê a aba.

## Pontos para decidir (Rafael) antes de ligar o piloto

1. **Texto jurídico / LGPD**: o aviso "Grupo de teste" é só orientação de uso. Os textos de LGPD do bônus e dos convites (rascunho T1 a T3)
   seguem **sem OK**; nada foi publicado.
2. **Contador e advogado**: confirmar o aspecto fiscal e dos conselhos antes de ligar, mesmo só para o piloto.
3. **"Pagamento em dia"** depende de o profissional registrar a sessão como paga.
4. **Free x premium**: quem entra no piloto é escolha manual do administrador; a regra de elegibilidade continua em aberto.
5. **Presentear sessão** (etapa 3) continua desenhada e **não construída**, para depois do teste.
