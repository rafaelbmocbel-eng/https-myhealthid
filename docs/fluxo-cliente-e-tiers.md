# Fluxo do cliente e regras por tier (especificação do Rafael — 16/07/2026)

> Fonte da verdade do produto. Toda mudança no portal do cliente deve respeitar
> este fluxo. Não alterar sem decisão explícita do Rafael.

## O fluxo de entrada do cliente (ordem obrigatória)

1. **Responder o MyID** — sempre o primeiro passo. (Exceção decidida pelo Rafael em 02/11/2026: o
   **check-in semanal** pode ser respondido antes, mas o app continua pedindo o MyID em primeiro lugar;
   ver "Atualização — Check-in semanal" no fim deste arquivo.)
2. **Histórico clínico** — as respostas geram *achados clínicos sugeridos*
   (via triagem por IA) que entram na **fila de revisão do profissional** e,
   aprovados, alimentam o **Avatar Clínico** do cliente (visível na área do
   cliente dentro do app do profissional).
3. **Contar o caso clínico (opcional)** — como começou, onde dói, o que piora
   etc., por voz (ditado) ou texto.
4. **Cliente sem terapeuta** — o app deve direcioná-lo (ex.: convite para o
   marketplace "Encontrar profissional").

## Regras por tier

### Cliente NÃO pago (free)
- Responde: MyID + histórico clínico + história atual de dor + **os questionários que o próprio MyID indicar**
  (ver "Atualização — Funil de questionários e Seu mapa" no fim deste arquivo; antes disso ficavam só no Premium).
- Recebe: **somente dicas geradas pela IA** (nível gratuito, seguras e gerais)
  + o Relatório de Avaliação (devolutiva).
- NÃO recebe: avatar montado, planos de treino/nutrição personalizados.

### Cliente PREMIUM (paga a plataforma)
- Tudo do free, e:
- **Avatar Clínico montado por um profissional** — a conta é direcionada para
  um profissional revisar os achados e montar o avatar.
- **Questionários específicos baseados em evidência científica** (a criar) que
  norteiam: treino personalizado, dicas de tratamento fisioterapêutico e plano
  nutricional.
- Os planos gerados **não substituem um profissional**. Planos mais elaborados
  exigem **acompanhamento presencial** — modelo misto ("tratamento
  acompanhado").

## Princípios permanentes
- Mensagens automáticas: SÓ para cliente cadastrado e ativo; toda automática
  registrada na conversa do Zap.
- Conteúdo clínico gerado por IA: o profissional revisa antes de chegar ao
  cliente (exceto o nível gratuito de dicas/devolutiva, que é geral e seguro).
  Para o plano que o cliente Premium gera sozinho, quem revisa e chancela é a
  equipe científica MyHealthID (ver a atualização de 08/10/2026 abaixo).
- Nomenclatura única: "Treinos" (prescritos), "Meu Plano (IA)" (premium),
  "Exercícios & dicas do MyID" (grátis); moeda única "XP".

## Atualização (decisão do Rafael) — Aba única "Plano de tratamento"

O portal do cliente passa a ter UMA aba **"Plano de tratamento"**
(`/paciente/exercicios`) que reúne TODAS as áreas num só lugar:
**Reabilitação, Personal (treino), Nutricional, Psicológico, Médico** — cada
uma mostra o plano/diretriz que o profissional **confirmou/liberou** (via o hub
"Diretrizes" na área do profissional). O treino interativo (marcar exercício
feito, XP, player de sessão — tabela `studio_treinos`) é uma **seção dentro**
dessa aba, não uma aba separada. As rotas antigas `/paciente/plano-ia` e
"Acesso rápido" apontam para essa aba única.

Onde o profissional cria: **Perfil do paciente → aba "Diretrizes"** (uma
sub-aba por área). Cada área tem "Liberar/enviar ao portal" (o "confirmar"). O
construtor manual de treino (exercício a exercício) fica na sub-aba **Personal**.

Regras por tier (reforço):
- **Free**: só o profissional cria o plano; o cliente apenas VÊ o que foi
  liberado. Sem botão de gerar por IA.
- **Premium**: além do que o profissional monta, o cliente pode GERAR o próprio
  plano por IA a partir de MyID + questionários + anamnese. *(Atualizado em
  08/10/2026: o plano gerado passa pela chancela da equipe científica antes de
  chegar ao cliente; ver a última seção.)*
- **Free que respondeu todos os questionários**: o profissional pode montar o
  plano completo com tudo que tem (avaliação presencial + MyID + formulários),
  editar e confirmar — e aí aparece para o cliente na aba "Plano de tratamento".
- Prescrever/liberar treino: Educador Físico **ou** Fisioterapeuta.

## Atualização (decisão do Rafael, 08/10/2026) — Plano do cliente Premium com chancela da equipe científica

> Esta seção atualiza a regra "Premium: o cliente pode GERAR o próprio plano por
> IA" (agora com chancela da equipe científica) e encerra o período, a partir de
> 07/10/2026, em que só o profissional criava planos. O histórico acima fica
> preservado de propósito.

Palavras do Rafael:

> Planos de exercícios e nutricionais podem ser gerados apenas se o cliente
> pagar, e só baseados no MyID, nos outros formulários que aparecem a partir das
> respostas do MyID e no histórico clínico que o próprio cliente preenche no
> portal. Depois disso esses planos são chancelados pelos profissionais
> científicos que trabalham com a marca myhealthid.com.br. Mesmo assim, para um
> treino e um plano nutricional melhores, o app indica a procura de um
> profissional que use o app myhealthid.com.br.

### O que vale

1. **Só quem paga gera.** O cliente só gera treino ou plano nutricional se a
   conta for Premium (`pacientes.tipo_conta = 'wellness_premium'`). O teste
   grátis de 7 dias **deixou de dar direito** a gerar plano. Sem Premium a edge
   responde HTTP 402 com mensagem acolhedora e o portal mostra o convite Premium.
   **Nutrição está desligada por padrão** (decisão de 08/10/2026): enquanto o Rafael não ligar o plano
   nutricional Premium, a edge responde HTTP 403 `nutricao_em_breve` ("O plano nutricional Premium estará
   disponível em breve.") e nenhum plano de nutrição é chancelado nem chega ao cliente. O treino não depende disso.
2. **Só com o que é do cliente.** O plano gerado pelo cliente usa apenas:
   MyID, questionários clínicos que nascem das respostas do MyID, histórico
   clínico (`historico_clinico`, queixa e história atual preenchidos pelo
   próprio cliente) e anamnese nutricional. **Não entram**: avaliação
   presencial, achados do avatar, notas do profissional, exames do profissional
   (bioimpedância etc.) nem a avaliação por voz. O registro
   `_governanca.fonte.insumos` do plano lista só o que de fato entrou. A triagem
   de segurança continua lendo os dados completos do banco: o que o profissional
   registrou ainda pode bloquear o cliente (falso negativo é risco de saúde).
3. **Chancela antes de chegar ao cliente.** O plano gerado vai para a fila da
   **equipe científica MyHealthID** (tabela `plano_cliente_chancela`, status
   `aguardando`). Até ser chancelado, o cliente **não vê o conteúdo**: vê só o
   status "Em revisão pela equipe científica MyHealthID". Quando chancelado, o
   plano aparece com o selo "Chancelado pela equipe científica MyHealthID ·
   nome, perfil · data · vN". A equipe também pode editar o plano antes de
   chancelar ou recusar com um recado curto ao cliente (o cliente vê o recado,
   nunca as notas internas).
4. **Novo plano não apaga o antigo.** Se o cliente gera de novo (por exemplo
   "Senti incômodo" no treino), o plano novo volta para a fila e o último
   chancelado continua visível até o novo ser chancelado. Só existe um plano
   aguardando por cliente e tipo: enquanto ele estiver dentro do prazo da equipe e
   não for chancelado, recusado ou cancelado, gerar outro do mesmo tipo é
   recusado (HTTP 409, antes de gastar IA), para não tirar da fila um plano que a
   equipe está lendo e não multiplicar o custo. Duas saídas para o cliente: o pedido
   **estourou o prazo** da equipe (então ele pode pedir de novo e o pedido parado vira
   `substituido`) ou ele **cancela** o próprio pedido aguardando
   (`cancelar_pedido_plano_cliente`, status `cancelado`).
5. **O profissional do paciente segue o fluxo atual, mas só verificado.** Ele continua criando, editando e
   liberando planos pelo fluxo atual (`planos_treino` / `planos_alimentares` +
   `liberar_plano`); para gerar o plano por IA ele precisa estar **verificado** pelo administrador (ver abaixo). Se o paciente tem um plano do profissional **liberado**, ele
   tem **precedência** na exibição sobre o plano chancelado pela equipe.
6. **Sempre indicar um profissional.** O portal mostra o convite "Para um treino
   e plano nutricional ainda melhores, procure um profissional que use o
   MyHealthID" (rota `/paciente/profissionais`). Se o paciente já tem terapeuta,
   o texto vira "Seu profissional no MyHealthID pode refinar e acompanhar este
   plano". Isso reforça a regra antiga: os planos **não substituem** um
   profissional; planos mais elaborados pedem acompanhamento presencial.

### Equipe científica e quem chancela o quê

Atualização do pacote de segurança (decisões do Rafael, 08/10/2026, migration
`20261008100000_pacote_seguranca_chancela.sql`):

- **Quem é da equipe**: flag `profiles.equipe_cientifica`, mantida só pelo super-admin com
  `definir_equipe_cientifica(email, ativo, areas)`. O próprio usuário não consegue ligá-la, nem mudar as
  áreas, no seu perfil (gatilho). **Ativar exige o profissional verificado.** A conta
  `rafaelbmocbel@gmail.com` entra marcada, verificada e com as duas áreas, e conta como equipe mesmo sem a flag.
- **Verificação do profissional** (nova): `profiles.perfil_profissional_confirmado` só significa "travou a
  escolha da profissão" (autoatendido) e **não prova nada**. A verificação é outra: o profissional informa o
  registro no conselho (`solicitar_verificacao`, 3 a 40 caracteres, grava `registro_profissional` e **não**
  verifica) e **só o super-admin** concede `verificado`, `verificado_em` e `verificado_por`
  (`verificar_profissional`, na tela de administração). Um gatilho reverte, em silêncio, qualquer outra
  tentativa de mexer nesses campos (inclusive o usuário se verificar, por UPDATE, INSERT ou upsert). Trocar o
  registro ou a profissão de quem estava verificado **derruba a verificação e a vaga na equipe** (a
  verificação valia para aquele registro); revogar pelo administrador faz o mesmo. Para verificar, o
  registro precisa ter sido informado. O histórico (quem, quando, registro, nota) fica em
  `profissional_verificacao_log`. As outras contas profissionais que já existiam **não** foram verificadas:
  ficam pendentes até o Rafael conferir o registro.
- **Áreas por revisor**: `profiles.equipe_areas` (`'treino'`, `'nutricao'`), alterável só pelo super-admin.
  Quem não tem a área do plano não chancela nem edita o plano daquela área.
- **`chancelar_plano_cliente` exige**, nesta ordem (cada erro vai com um HINT para o front):
  1. ser da equipe científica (`sem_permissao_area`);
  2. se o plano é de **nutrição**, o plano nutricional Premium estar ligado (`nutricao_desligada`). Vale
     para **todos, inclusive o super-admin**: com a nutrição desligada nada de nutrição chega ao cliente;
  3. perfil **verificado** (`nao_verificado`; o super-admin dispensa);
  4. a área do plano em `equipe_areas` **e** o perfil profissional da área, treino = `educador_fisico` ou
     `fisioterapeuta`, nutrição = `nutricionista` (`sem_permissao_area`). O super-admin atua em qualquer área
     só como exceção de teste, e o carimbo registra `por_perfil = 'super_admin'` quando o perfil dele não é o da área;
  5. não ser o plano da própria conta (`conflito_interesse`), salvo a autochancela abaixo;
  6. **revisão de segurança do conteúdo atual** (presa ao hash). Sem revisão válida (por exemplo, a IA fora
     do ar) só chancela com `p_justificativa` de **15 caracteres ou mais**, e o carimbo marca
     `sem_revisao: true` e `motivo_sem_revisao` (HINT `revisao_obrigatoria` se faltar). Risco `alto`
     continua exigindo justificativa de 15+ (`justificativa_obrigatoria`), **inclusive** quando o plano foi
     editado depois da revisão (editar não apaga o alerta: o carimbo guarda `risco_anterior_desatualizado`).
- **Recusar** exige equipe e perfil verificado (o super-admin dispensa); não exige área nem perfil da área,
  porque recusar é o lado seguro. **Editar** o plano na fila exige o mesmo que chancelar (equipe, verificado,
  área e perfil da área).
- **Autochancela**: o super-admin pode chancelar o plano da **própria** conta (exceção de teste) **só
  enquanto não existir outro membro da equipe científica verificado**. Quando existir, a exceção some
  sozinha (`conflito_interesse`). Quando usada, o carimbo traz `autochancela: true`, que o selo do portal e do
  PDF mostram. Ninguém além do super-admin chancela ou recusa o plano da própria conta, e o super-admin
  pode sempre recusar.
- **Prazo e atraso**: o prazo da equipe é `prazo_chancela_dias_uteis` (padrão **2 dias úteis**, de 1 a 10).
  Dias úteis são segunda a sexta, sem feriados, no calendário de Brasília. O prazo termina às 23:59:59 do
  N-ésimo dia útil depois do dia em que o pedido foi gerado (pedido de sexta com prazo 2: vence na terça); o
  pedido está `atrasado` depois desse instante. A fila (`fila_chancela`) devolve por item
  `dias_uteis_na_fila`, `atrasado`, `pode_chancelar` e `motivo_nao_pode`, e põe os atrasados primeiro.
- **Nutrição Premium desligada por padrão**: `plano_cliente_config` guarda `nutricao_premium_ativa` (padrão
  `false`) e o prazo. Leitura por `plano_cliente_config()` (qualquer usuário logado), escrita só por
  `definir_config_plano_cliente` (super-admin). Com a nutrição desligada, a edge `gerar-plano-alimentar`
  responde ao cliente HTTP 403 `nutricao_em_breve` ("O plano nutricional Premium estará disponível em
  breve."), antes de olhar Premium ou a fila. O caminho do profissional não é afetado.
- **Caminho profissional das edges de geração**: `gerar-plano-treino` e `gerar-plano-alimentar` com um
  paciente de quem é o terapeuta passam a exigir o perfil **verificado** (o super-admin vale sempre, pelo
  e-mail da conta): senão HTTP 403 `profissional_nao_verificado` ("Seu perfil profissional ainda não foi
  verificado pela equipe MyHealthID"). **Efeito imediato**: enquanto o Rafael não verificar os profissionais já
  cadastrados, eles não geram plano por IA para os pacientes.
- **Aviso ao cliente**: depois de chancelar ou recusar, a fila chama a edge `notificar-plano-cliente`
  (`{ plano_id }`), que manda um WhatsApp curto e sem conteúdo clínico (nem o recado da recusa), só para
  cliente cadastrado e ativo, com a pausa geral das automações e o registro na conversa do Zap. Sai **sempre pela
  conta da marca** (administrador), nunca pelo profissional do cadastro do cliente (o cliente edita o próprio
  cadastro); uma única vez por plano decidido. Best-effort: sem WhatsApp configurado o aviso não sai e o portal
  continua mostrando o status.
- **Teto de pedidos**: o cliente faz no máximo 3 pedidos por tipo de plano em 24 horas (decididos, cancelados e
  substituídos contam). Sem isso, cancelar o pedido (que libera o seguinte na hora) viraria geração de IA sem
  limite. Passou do teto, a edge responde 429 `limite_pedidos` antes de gastar IA. O número 3 é provisório e está
  em `plano_cliente_limite_pedidos_24h()`.
- **Revisão de segurança parcial**: plano maior que o limite da IA é revisado só no começo (`plano_truncado`); isso
  não vale como revisão completa. O revisor precisa da mesma justificativa de 15+ caracteres e o carimbo registra
  `revisao_parcial`. Com a nutrição desligada, nenhum plano nutricional da equipe chega ao cliente, nem os já
  chancelados (o plano alimentar do profissional do paciente segue valendo).
- A equipe vê só o **primeiro nome e a idade** do cliente na fila (nada de
  sobrenome, telefone ou e-mail). O cliente e o profissional comum não têm acesso
  à tabela; o cliente lê pelas RPCs `meu_status_plano_cliente` (nunca devolve o
  conteúdo; devolve também `prazo_previsto`, `atrasado` e `pode_regenerar`) e `meu_plano_liberado` (só o chancelado).

### Padrões adotados que o Rafael pode mudar

| Padrão | Onde mudar |
|---|---|
| "Pago" = só `wellness_premium` | `POLITICA_PLANO_CLIENTE.tiposContaQueGeram` em `supabase/functions/_shared/plano-cliente.ts` |
| Insumos permitidos ao cliente | `POLITICA_PLANO_CLIENTE.insumosDoCliente` (mesmo arquivo) |
| Nutrição Premium ligada/desligada | RPC `definir_config_plano_cliente('nutricao_premium_ativa', true)` (super-admin, tela de administração) |
| Prazo da equipe (dias úteis, 1 a 10) | RPC `definir_config_plano_cliente('prazo_chancela_dias_uteis', 2)` |
| Feriados não contam no prazo (hoje só seg–sex) | função SQL `dias_uteis_entre` e `plano_cliente_prazo_ate` |
| Quem verifica profissionais | só o super-admin: `verificar_profissional` (tela de administração) |
| Quem entra na equipe e em quais áreas | `definir_equipe_cientifica(email, ativo, areas)` (super-admin) |
| Perfis que chancelam treino / nutrição | função SQL `plano_cliente_perfil_ok` (e `PERFIL_EXIGIDO` em `usePodeChancelar`, só para o front) |
| Mínimo de 15 caracteres da justificativa e regra da revisão obrigatória | função SQL `chancelar_plano_cliente` + `exigeJustificativa`/`validarChancela` em `src/lib/chancela.ts` |
| Exceção de autochancela do super-admin | função SQL `plano_cliente_motivo_bloqueio` (e `plano_cliente_ha_outro_revisor`) |
| E-mail do super-admin | função SQL `eh_super_admin` (e `SUPER_ADMINS` no front); `profissional_verificado` e `plano_cliente_remetente_aviso` repetem o e-mail |
| Tetos do pedido do cliente (frequência, duração, refeições, tamanho dos textos) | `POLITICA_PLANO_CLIENTE.limitesPedido` (mesmo arquivo) |
| Janela e texto do aviso por WhatsApp | `supabase/functions/_shared/aviso-plano-cliente.ts` |
| Cliente não vê o conteúdo antes de chancelado | `meu_plano_liberado` só devolve `status = 'chancelado'` |
| Quem concede Premium | só `service_role` (pagamento) e super-admin, pelo gatilho `pacientes_protege_tipo_conta` |

### Onde está no código

- Migrations `supabase/migrations/20261008000000_plano_cliente_chancela.sql` (tabela
  `plano_cliente_chancela`, `profiles.equipe_cientifica`, `eh_equipe_cientifica`, `fila_chancela`,
  `chancelar_plano_cliente`, `recusar_plano_cliente`, `meu_status_plano_cliente`, `meu_plano_liberado` com
  `origem`, `registrar_plano_cliente_chancela`) e `20261008100000_pacote_seguranca_chancela.sql` (verificação,
  áreas, configuração, prazo em dias úteis, status `cancelado`, `cancelar_pedido_plano_cliente`, regras novas
  de chancela e fila). Esta última é idempotente e não apaga tabelas, colunas nem funções; a única remoção é a
  da regra antiga de status da tabela (uma constraint, que entra substituída por `plano_cliente_chancela_status_v2`).
  A assinatura antiga `definir_equipe_cientifica(email, valor)` continua existindo como atalho que delega à nova com
  as áreas do perfil do alvo; por isso **chame a nova com 3 argumentos** (`..., true, array['treino']`) ou nomeie
  `p_ativo`: a chamada posicional de só 2 argumentos fica ambígua entre as duas e o Postgres recusa. Quem estava
  na equipe sem ser verificado perde a vaga nessa migration (fica no log); ninguém além do administrador é
  verificado por ela.
- Edges `gerar-plano-treino` e `gerar-plano-alimentar` (Premium, insumos do cliente, gravação na fila,
  nutrição desligada, profissional verificado), `revisar-plano-seguranca` (aceita
  `tabela: 'plano_cliente_chancela'` para a equipe) e `notificar-plano-cliente` (aviso por WhatsApp). Lógica
  pura em `supabase/functions/_shared/plano-cliente.ts` e `_shared/aviso-plano-cliente.ts`; testes em
  `src/test/planoClienteChancela.test.ts`, `src/test/avisoPlanoCliente.test.ts`,
  `src/test/migracaoPacoteSegurancaChancela.test.ts` e `src/test/motoresPlano.test.ts`.
- Portal do cliente: `src/pages/paciente/PacientePlanoIA.tsx` (gerador Premium, status
  "em revisão"/"recusado", plano chancelado com selo da equipe, convite para procurar um
  profissional) e `src/pages/paciente/PacienteTreinoCompleto.tsx` (treino/nutrição completos,
  agora **somente leitura**, lidos de `meu_plano_liberado`: sem editar nem compartilhar, para
  não burlar a chancela). O portal não lê mais `planos_ia_cliente`. O que o cliente vê no pacote de
  segurança (chamadas em `src/lib/planoClienteApi.ts`, textos em `src/lib/geracaoPlano.ts`):
  - pedido aguardando mostra "Previsão: até dd/mm/aaaa" (o `prazo_previsto` do servidor, no fuso de Brasília);
    passado o prazo, em vez da previsão aparece um recado acolhedor ("Sentimos muito...") que oferece pedir
    de novo (o novo pedido substitui o parado) ou cancelar;
  - **Cancelar pedido** (com confirmação) só aparece com o pedido aguardando e chama
    `cancelar_pedido_plano_cliente`; se a equipe decidiu antes, o cliente é avisado e a tela mostra a decisão;
  - o botão de gerar de novo só fica habilitado quando o servidor diz `pode_regenerar` (o "Senti incômodo" do
    treino segue a mesma regra);
  - com `nutricao_premium_ativa = false` (padrão, inclusive quando a leitura da configuração falha) o card da
    nutrição mostra "Plano nutricional Premium: em breve" no lugar do botão e **não há "Gerar os dois"**: só o
    treino é oferecido; se o servidor responder 403 `nutricao_em_breve` com a tela desatualizada, o portal
    avisa com gentileza e passa a mostrar o "em breve". Um plano alimentar já chancelado continua visível;
  - o selo de uma autochancela termina com "Autochancela (teste interno)"; o cliente nunca vê revisão de
    segurança, justificativa nem "sem revisão" (a RPC `gov_publico` já remove isso);
  - o 403 `profissional_nao_verificado` (caminho do profissional nas edges) vira uma mensagem acolhedora nos
    cartões de geração do profissional (`mensagemErroGeracao`).
- Fila da equipe científica: `/chancela` (`src/pages/ChancelaEquipe.tsx`), visível só para quem
  `eh_equipe_cientifica()`; o hook compartilhado é `src/hooks/useEquipeCientifica.ts`; a configuração do
  plano do cliente vem de `src/hooks/usePlanoClienteConfig.ts`; as chamadas às RPCs ficam em
  `src/lib/chancelaApi.ts`.
- Detalhes da triagem e da resposta das edges: `docs/triagem-planos.md`.

### Ordem de publicação

1. Aplicar as migrations `20261008000000_plano_cliente_chancela.sql` e `20261008100000_pacote_seguranca_chancela.sql`
   (nessa ordem). **A versão registrada no banco precisa ser igual à do nome do arquivo.** O `apply_migration`
   do MCP grava a versão com o horário real da aplicação; se isso acontecer, rode `list_migrations` e
   renomeie o arquivo (`git mv`) para a versão devolvida antes do commit — senão o `supabase db push` do deploy
   automático aborta ("Remote migration versions not found in local migrations directory") e o passo de deploy
   das edges nem roda. Alternativa: aplicar o SQL (`execute_sql`) e inserir em
   `supabase_migrations.schema_migrations` a linha com a versão e o nome do arquivo. As migrations são
   idempotentes, então um `db push` residual não corrompe nada.
2. Publicar as edges `gerar-plano-treino`, `gerar-plano-alimentar`, `revisar-plano-seguranca` e
   `notificar-plano-cliente` (dependem da tabela e das RPCs das migrations) e conferir com
   `list_edge_functions` que as quatro estão na versão nova.
3. Só então publicar o front. Vercel e a GitHub Action de deploy correm em paralelo num mesmo push:
   com tudo no mesmo commit existe uma janela de minutos com o front novo e as edges antigas (a fila da equipe
   chamaria a `notificar-plano-cliente` ainda inexistente e as RPCs novas dependem das migrations). Para
   evitar, faça **dois pushes**: primeiro só `supabase/**` (migrations, edges, `_shared`, docs), espere a
   Action ficar verde, e depois o commit com `src/**`. Alternativa: publicar as edges pelo MCP
   (`deploy_edge_function`) antes do push do front. A migration antes do front não causa problema.
4. Depois de publicar: abrir a tela de administração, conferir o registro de cada profissional e verificá-lo
   (quem ainda não informou o registro precisa enviá-lo antes). Até lá, os profissionais já cadastrados
   (além do Rafael) recebem 403 `profissional_nao_verificado` ao gerar plano por IA. Depois, designar a equipe:
   `select public.definir_equipe_cientifica('email@...', true, array['treino']);` (como super-admin ou
   service_role; o profissional precisa estar verificado e as áreas são `treino` e/ou `nutricao`).
5. Para abrir a nutrição Premium ao cliente: pela tela de administração (interruptor "Plano nutricional Premium")
   ou `select public.definir_config_plano_cliente('nutricao_premium_ativa', 'true'::jsonb);` **logado como
   super-admin**: a RPC confere `eh_super_admin()` pelo e-mail do JWT, então no editor SQL (sem sessão) ela recusa
   com "Apenas o administrador MyHealthID". O mesmo vale para `verificar_profissional` e `profissionais_admin`.
   Antes de ligar, ter ao menos um nutricionista verificado na equipe com a área `nutricao`.

## Atualização (decisão do Rafael — 18/10/2026) — Aplicações e laudo do movimento só para quem paga

- **Aplicações** (dinamometria, dosagem e análise angular, incluindo a aba "Laudo (beta)" e o PDF do laudo do movimento) são o módulo
  de plano `aplicacoes`: só profissional com plano pago (ou em período de teste do plano) usa. Sem assinatura vigente, o item some do menu
  e as rotas redirecionam para `/precos`.
- **Quem vê o laudo** é só quem paga. O laudo continua sem ir ao cliente: se for liberado a ele, só ao cliente Premium e depois de decisão
  explícita do Rafael.
- O módulo entra nos planos pagos ativos (Essencial, Profissional e Clínica) por migração; o Rafael pode retirar de um plano no Admin
  (cada plano edita o que abre). O dono do produto (super-admin) acessa sempre.
- Implementação: módulo em `src/lib/modulosPlano.ts`, guarda `ModuloGuard` nas seis rotas das aplicações e filtro do menu em
  `AppSidebar.tsx`; migração `20261018220000_modulo_aplicacoes_planos.sql`; testes em `src/test/aplicacoesPlanoPago.test.tsx`.

## Exclusão da conta do cliente (19/10/2026)

Pedido do Rafael, a partir de um caso real: um profissional criou por engano um perfil de **cliente** com o próprio e-mail e
queria usar o **mesmo e-mail como profissional**. Como o e-mail já existia como usuário de cliente, o cadastro não criava outra
conta e o login (senha ou Google, que liga ao mesmo usuário) devolvia a conta de cliente, que `Auth.tsx` mandava em silêncio ao portal.

**Decisões de produto**

- O **cliente pode excluir a própria conta**, sozinho, em Perfil > "Excluir minha conta". A exclusão é **definitiva**.
- Apaga o **login** (`auth.users`), o **acesso ao portal** (`portal_pacientes`) e o que é só do cliente.
- Os **registros clínicos feitos por profissionais que atendem o cliente** (`public.pacientes` e tabelas filhas) **permanecem com o
  profissional** (guarda de prontuário) e só perdem o vínculo de login (`user_id` vira `NULL`). A interface diz isso com clareza:
  o cliente perde o acesso a esses registros.
- Depois de excluir, o mesmo e-mail pode ser usado para criar outra conta, **inclusive de profissional**.
- **Conta de profissional nunca é excluída por este caminho** (a RPC recusa com `conta_de_profissional`; a tela manda falar com o suporte).
- **A guarda de prontuário por profissionais deve ser confirmada pelo Rafael com o jurídico** (prazo, base legal e o que o cliente
  pode pedir de volta).

**Como a tela se comporta**

- Confirmação digitando `EXCLUIR`; quem tem login por senha também informa a senha (conta só Google não pede senha e é avisada de que
  pode ser preciso entrar de novo). Erros da RPC (`nao_autenticado`, `confirmacao_invalida`, `conta_de_profissional`,
  `conta_nao_e_de_cliente`, `senha_obrigatoria`, `senha_incorreta`, `reautenticar`) viram mensagens em português; `reautenticar` e
  `nao_autenticado` oferecem "Sair e entrar de novo".
- Sucesso: encerra a sessão, limpa os caches (React Query e os caches de papel dos guardas), mostra o aviso "Conta excluída" e vai à
  página inicial.
- Em `/auth?modo=cadastro` (CTA "Começar como profissional") com **cliente logado**, não há mais redirecionamento silencioso: aparece o
  cartão "Esta conta é de cliente" com três saídas ("Continuar como cliente", "Excluir minha conta de cliente e criar perfil
  profissional" e "Sair"). Depois de excluir por ali, volta ao cadastro com o e-mail preenchido. Nos demais casos o comportamento é o de
  antes (cliente em `/auth` vai ao portal; profissional vai a `/hoje`; `?redirect=` preservado).
- A aba de cadastro ganhou uma dica estática (sem revelar se o e-mail existe) apontando o caminho pelo portal do cliente.
- Implementação: `src/components/paciente/ExcluirContaCliente.tsx`, `CartaoContaDeCliente.tsx`, `src/lib/contaCliente.ts`; RPC
  `excluir_minha_conta_cliente(p_confirmacao, p_senha, p_aceita_perder_premium)`; testes em
  `src/test/excluirContaCliente*.test.tsx`, `src/test/authCadastroContaCliente.test.tsx` e `src/test/routeRestorerCliente.test.tsx`.

**Correções depois da revisão (24/10/2026)**

- **Ficha que perde o cliente não pode ser reivindicada por estranho.** Ao desvincular, o link antigo do portal morre
  (`portal_token` vira `NULL`) e a ficha ganha `pacientes.vinculo_encerrado_em`. Enquanto estiver preenchida, nenhum caminho automático
  (`link_patient_user_by_email`, `link_patient_user_by_token`, `criar_paciente_do_portal`, nem UPDATE direto de `user_id`) religa a ficha
  a um login. O profissional libera gerando um **novo link do portal**. Pendência de produto: o cadastro do portal (`criar-conta-portal`)
  cria conta já confirmada sem provar a posse do e-mail; isso já afetava fichas pré-cadastradas e é decisão do Rafael.
- **Freio de senha sem prender conexão do banco.** A trava por usuário falha na hora (`tente_novamente`); a senha errada volta como
  `{ok:false, erro:'senha_incorreta', tentativas_restantes}` e 5 erros bloqueiam por 15 minutos (`muitas_tentativas`).
- **Cliente Premium ativo** (`tipo_conta = wellness_premium` ou `wellness_assinaturas` ativa) só exclui com aceite explícito: o diálogo
  mostra "Seu plano Premium será encerrado" (dias restantes não reembolsados) com caixa de ciência; o servidor recusa sem o aceite
  (`premium_requer_aceite`).
- **Proteção de profissional ampliada:** além dos sinais conhecidos, qualquer tabela de `public` com chave estrangeira para `auth.users`
  (fora as de cliente) que tenha linha do usuário bloqueia (`conta_de_profissional`); tabela nova entra na proteção sozinha.
- **Foto do cliente** (`paciente-avatars/<id do usuário>/avatar.jpg`, bucket público) é removida pela interface logo depois da exclusão
  confirmada e antes do logout; a referência na ficha retida também sai. Falha na remoção não desfaz a exclusão.
- **Concorrência:** as fichas do cliente são travadas antes de classificar; uma vinculação simultânea por profissional espera e a ficha é
  tratada como vinculada (o histórico não some). CPF legado inválido na ficha vira `cadastro_precisa_correcao`.
- **Interface:** foco volta ao botão que abriu o diálogo; erro sem campo próprio leva o foco ao aviso; a chamada tem limite de 20 s
  (depois diz que a conta pode já ter sido excluída); "Sair e entrar de novo" volta ao Perfil (ou ao cadastro profissional no cartão do
  `/auth`); se o logout falhar, o aviso e o e-mail sobrevivem ao recarregamento; mensagens que mandam falar com o suporte trazem
  `contato@myhealthid.com.br`.
- **Cadastro profissional pelo Google** deixa uma marca na sessão (`mh_auth_modo`) para o cartão "Esta conta é de cliente" aparecer na
  volta; `RouteRestorer` não restaura rota de profissional para cliente em `/auth`.

## Atualização (decisão do Rafael, 02/11/2026) — Check-in semanal de bem-estar

Questionário curto de autorrelato (fadiga, sono, dor muscular, estresse e humor de 1 a 5, cor da urina de 1 a 8 e,
para quem treina, recuperação de 0 a 10), respondido **toda semana** pelo cliente. Manual completo em
`docs/checkin-semanal.md`. Regras de produto:

- **Pode ser respondido antes do MyID, mas o app SEMPRE pede para o cliente começar (ou continuar) o MyID.** O check-in nunca
  é bloqueado por isso e o pedido do MyID nunca some: o MyID continua sendo "Seu próximo passo" no portal; o check-in é um
  passo secundário ("Check-in da semana") até o MyID estar concluído, e só depois passa a ser o próximo passo da semana.
- **Não altera a nota oficial do MyID.** A nota só muda no reteste; o check-in mostra a tendência entre um MyID e o seguinte
  (dimensões R, D e HID).
- **Todos os clientes** (gratuitos e premium) respondem pelo portal. O envio semanal automático pelo WhatsApp só acontece
  para o profissional que ligar o gatilho "Check-in semanal" em WhatsApp > Automações (desligado por padrão), para cliente
  cadastrado e ativo, e cada mensagem fica registrada na conversa do Zap.
- O cliente vê a **própria evolução** no portal (sem alertas); o profissional vê a evolução no perfil do cliente
  (aba Avaliação e aba Evolução e Prontuários), com comparação e alerta de queda.
- No **prontuário**: uma nota viva por cliente, "Check-in semanal (autorrelato do cliente)", atualizada a cada resposta, e uma
  nota de atenção quando há queda. São registros automáticos de autorrelato, não evolução escrita pelo profissional.

## Atualização (decisão do Rafael, 21/12/2026) — Funil de questionários e "Seu mapa" (fase 1, parte 1)

Decisão: o questionário **afunila no que for mais pertinente para o cliente, também no gratuito**. O encaminhamento a profissionais
que usam a plataforma é um atrativo para quem é profissional do MyHealthID. Quem quiser plano de exercícios e nutrição baseados em
questionários de evidência, ou dicas premium por setor (sono, energia, postura), paga o plano de cliente ou procura um profissional
do app. Em uma frase: **o gratuito avalia e encaminha; o pago age e acompanha.**

O que entrou nesta parte:

- **Questionários liberados para o gratuito.** A lista que o MyID indica (`instrumentosRecomendados`: PAR-Q+ e PSFS sempre; os demais
  conforme as dimensões) deixa de ter cadeado. Continuam **no Premium** só o que monta plano: a anamnese nutricional e o convite
  "Com as respostas, o Premium monta seu treino, fisioterapia e nutrição personalizados".
- **Uma coisa de cada vez.** Na tela "Seu mapa" aparecem no máximo 3 questionários pendentes (`LIMITE_FUNIL`), do mais para o menos
  grave segundo o próprio MyID (`ordenarFunil`; PAR-Q+ e PSFS primeiro); o resto fica em "Para depois". A aba "Treino personalizado"
  (`?foco=plano`) continua listando todos.
- **Tela "Seu mapa"** (`/paciente/mapa`, menu "Seu mapa"): três eixos — **Corpo, Mente, Vida e contexto** — com semáforo escrito
  (Tudo bem / Atenção / Prioridade; a cor nunca é a única informação), "Suas metas, escolhidas por você" (PSFS), resultados dos
  questionários como "X de Y" + faixa (PAR-Q+, Nórdico e IPAQ só mostram a faixa), o funil e "Seu próximo passo".
  Regras em `src/utils/myid/mapaCliente.ts`: dimensão de demanda (D, P, I, N) em atenção a partir de 6; de capacidade (R, C, AF, HID,
  NUT, ERG, EFI) até 5 (os mesmos cortes que chamam um questionário); **Prioridade** a partir de gravidade 8; sinais de alerta marcados
  no MyID põem o corpo em Prioridade e o mapa só informa o fato, sem texto de urgência ou orientação médica.
  **Os cortes de Prioridade (8) e o mapeamento questionário → eixo são calibrações provisórias** e serão revistas no piloto (fase 4).
- **Indicação de profissional.** O próximo passo abre "Encontrar profissional" já na categoria indicada
  (`/paciente/profissionais?categoria=…&origem=mapa`, com aviso "Indicado pelo seu mapa" e saída "Ver todos"). Categorias:
  Fisioterapia ← dor, função, ergonomia, Nórdico; Psicologia ← medo/crenças, PHQ-4, PHQ-9, PSS-10, STarT Back, ISI; Nutrição ← alimentação
  e hidratação; Educação Física ← atividade física e IPAQ. Sono, energia e humor sozinhos não indicam categoria.
- **Não muda** a nota do MyID, o questionário MyID nem o fluxo de entrada (MyID → histórico → contar o caso).
- **Banco:** a restrição `questionarios_clinicos_instrumento_check` só aceitava `parq, psfs, sbst, odi, ndi, isi, phq4`; IPAQ, PSS-10,
  Nórdico e WHOQOL-bref falhavam ao salvar. A migração `20261221120000_questionarios_clinicos_instrumentos_completos.sql` inclui os
  quatro (teste de banco `32_questionarios_clinicos_instrumentos.test.sql`).

Ficou para depois (precisa de decisão ou texto do Rafael):

- **Fase 2** — PHQ-9 já está montado no código e **fora do ar** (seção abaixo); PCS, TSK, CSI e painDETECT esperam a resposta das
  licenças (versão em português e licença conferidas em 21/12/2026, ainda sem confirmar nas páginas oficiais: ver
  `docs/instrumentos-fase-2-licencas.md`). **Fase 3** (remedir sozinho, episódios,
  linha do tempo, trilhas pagas por setor) e **fase 4** (piloto com 30 a 50 clientes antes de fixar cortes e fórmula nova).

### Parte 2 (21/12/2026) — pedido de contato com o mapa compartilhado

Mesmo dia, o Rafael pediu a Parte 2 e delegou a redação do consentimento ("confio em você"). No "Encontrar profissional", ao pedir contato,
o cliente pode **marcar, sem nada marcado de início**, o que o profissional recebe junto: o mapa (3 eixos), os resultados dos questionários
e as metas. O **histórico clínico não vai** (o profissional só o lê depois de aceitar o pedido, como já era). O profissional vê o resumo no
cartão do pedido (Configurações → Vitrine → Solicitações de pacientes) e **aceitar/recusar continua como antes**. O cliente pode parar de
compartilhar a qualquer momento; pedido recusado apaga o resumo. Texto, regras, onde mora o dado e o que o advogado deve conferir estão em
`docs/lgpd-cuidado-interdisciplinar.md` ("Compartilhar o mapa com o profissional indicado").

### Fase 2 — PHQ-9 (21/12/2026): no ar

O Rafael aprovou a tela de exemplo do acolhimento e as sugestões abaixo, viu as imagens da tela real e deu o OK final em 21/12/2026,
depois de conferido que o CVV 188 é gratuito e nacional (relatórios do próprio CVV e notícias; páginas do gov.br não foram lidas).

- **Lugar no funil:** MyID → PHQ-4 → PHQ-9. O PHQ-9 é o **segundo passo** depois do PHQ-4 e nunca o substitui. Ele é indicado quando o
  último PHQ-4 tem total 6 ou mais, ou quando as duas perguntas de humor (interesse e sentir-se para baixo) somam 3 ou mais. Depois de
  respondido, continua na lista mesmo que um PHQ-4 novo dê normal. Regra em `phq4IndicaHumor` e `instrumentosRecomendados`
  (`src/lib/instrumentosClinicos.ts`).
- **Texto:** as 9 perguntas, as respostas e a pergunta de dificuldade são os da versão oficial em português do Brasil, sem mudar
  palavras (só "freqüência" virou "frequência"). A pergunta de dificuldade **não entra na soma** e só aparece quando alguma das 9
  perguntas tem resposta acima de "nenhuma vez".
- **Resultado:** nota bruta de 0 a 27 e as faixas publicadas no manual (0–4 mínima, 5–9 leve, 10–14 moderada, 15–19 moderadamente
  grave, 20–27 grave) como **referência provisória**; os cortes do app só se fixam depois do piloto (fase 4). No mapa, moderada põe
  a Mente em atenção; moderadamente grave e grave põem em Prioridade (`SINAIS` em `src/utils/myid/mapaCliente.ts`). O cartão do
  profissional (`QuestionariosClinicosCard`) destaca as três faixas mais altas.
- **Item 9:** qualquer resposta acima de "nenhuma vez" abre o acolhimento (`AcolhimentoItem9`, para free e premium) antes do
  resultado: CVV 188, SAMU 192, achar um profissional de Psicologia e "Continuar". O acolhimento **não guarda nada e não avisa
  ninguém**. O "aviso ao profissional vinculado" **não foi construído**: depende de advogado ou encarregado de dados.
- **Banco:** a migração `20261221140000_questionarios_clinicos_phq9.sql` inclui `phq9` na restrição
  `questionarios_clinicos_instrumento_check` (teste de banco `34_questionarios_clinicos_phq9.test.sql`).
- **Liberado:** `AGUARDANDO_LIBERACAO` (`src/lib/instrumentosClinicos.ts`) ficou vazia. A lista continua existindo para os próximos
  instrumentos: ao montar um novo, ponha o id nela e só tire quando o Rafael der o OK final. A tela de questionários do plano e a do
  mapa oferecem o PHQ-9 sozinhas. O lembrete do painel inicial (`PacienteDashboard`) ainda não o sugere, porque não lê o PHQ-4.

### Questionário uma pergunta por tela e retorno depois de enviar (21/12/2026)

O Rafael aprovou a tela de exemplo e pediu para construir. Vale para todo questionário de perguntas fechadas (o PSFS, com atividades
e barras, continua como antes).

- **Uma pergunta por tela** (`QuestionarioPorTela.tsx`): "Pergunta 3 de 9" com barra de progresso, respostas em botões grandes (mínimo
  56 px), a instrução oficial do instrumento sempre visível. **Tocar na resposta avança** (espera 260 ms; sem espera quando o aparelho
  pede menos movimento). "Pergunta anterior" volta e mantém a resposta. A pergunta que depende das anteriores (dificuldade do
  PHQ-9) entra como "Pergunta extra". No fim, a tela "Tudo pronto para enviar" deixa conferir ou enviar.
- **Sair no meio:** com alguma resposta marcada, o app pergunta antes ("Sair e perder as respostas" ou "Continuar respondendo"). Nada
  é guardado antes de enviar; guardar rascunho ficou para depois, se o Rafael quiser.
- **Retorno** (`RetornoQuestionario.tsx`, regras e textos em `src/lib/retornoQuestionario.ts`): nota "X de Y", a faixa, uma barra com a
  marca, o significado em linguagem simples, "Na última vez, em dd/mm, você tinha N pontos" (só quando já existe resposta anterior),
  aviso com CVV 188 e SAMU 192 nas duas faixas mais altas do PHQ-9 e a frase "Isto é uma triagem para orientar o cuidado. Não é um
  diagnóstico." O **próximo passo** vem do mesmo critério do mapa: resultado que põe o mapa em atenção leva a "Encontrar um profissional
  de <categoria>"; o resto leva a "Ver meu mapa" e ao próximo questionário da fila. `CATEGORIA_DO_INSTRUMENTO` e `nivelDoResultado`
  ficam em `mapaCliente.ts`, para o retorno e o mapa nunca discordarem.
- **Ordem com o item 9:** o acolhimento aparece primeiro; o botão "Continuar" leva ao retorno. O aviso curto ("Respondido!") foi
  substituído pelo retorno.
- **Textos:** o PHQ-9 foi aprovado na tela de exemplo. Os outros nove (PHQ-4, PSS-10, ISI, SBST, Nórdico, IPAQ, WHOQOL, PSFS e PAR-Q+)
  foram aprovados pelo Rafael em 21/12/2026 numa página de revisão e estão em `FAIXAS_DO_RETORNO`. Nenhum texto diz "para a clínica".
- **Regra do Rafael (21/12/2026): nada que assuste** ("crítico", "grave", "alto risco") nos textos nem nos nomes de faixa que o cliente
  lê. O nome para o cliente sai de `rotuloParaCliente` (`instrumentosClinicos.ts`): ele troca só os termos fortes (ex.: "Insônia grave" vira
  "Sono bastante prejudicado") e vale no retorno, na lista "Respondidos" e no mapa. O cartão do profissional continua com os termos
  técnicos (`CLASSIFICACAO_LABEL`). As faixas do PHQ-9 ficaram como ele aprovou. As cores das faixas mais altas dos novos são laranja,
  não vermelho. O teste `retornoQuestionario.test.ts` barra palavra que assusta nos textos novos.
- **Dor leva a fisioterapeuta ou médico:** o SBST (dor) passou a indicar **Fisioterapia** (antes Psicologia) no mapa e no botão do
  retorno, e já no médio risco (`PROFISSIONAL_ALEM_DO_MAPA`); os textos de dor dizem "fisioterapeuta ou médico". Não há categoria
  "Médico" na busca de profissionais, então o médico aparece só no texto. O nome do SBST para o cliente é "START Back — como está sua dor".
- **Sem barra de faixas** no SBST (a faixa depende também das 5 perguntas emocionais) e no PSFS (nota com decimais); a nota do PSFS
  aparece com vírgula ("5,7 de 10").

### Evolução dos questionários no "Seu mapa" (decisão do Rafael, 22/12/2026)

O cartão "Resultados dos questionários" do mapa mostra, além do último resultado, se mudou desde a vez anterior. Tela de exemplo aprovada
pelo Rafael antes de construir; as quatro decisões abaixo foram aprovadas como estão.

- **Três palavras, sem vermelho:** "Melhorou", "Parecido" e "Mais difícil que antes" (e "Primeira resposta" quando só há uma). No
  "Mais difícil que antes" a folha diz que isso acontece e sugere conversar com um profissional de saúde. Nada de "piorou".
- **Só a mudança de faixa conta** (`mudancaEntreFaixas`): usa as faixas já aprovadas, sem corte novo. Dentro da mesma faixa é "Parecido",
  mesmo com a nota diferente. Uma nota a mais na borda da faixa pode virar "Mais difícil que antes"; ajustar depois do piloto (fase 4).
- **Refazer:** só uma frase ("Você pode refazer a partir de dd/mm"), sem lembrete no WhatsApp. 4 semanas para PHQ-9, PHQ-4, PSS-10, ISI,
  PSFS e SBST; 3 meses para qualidade de vida, Nórdico e IPAQ. Datas de outro ano mostram o ano. Os prazos também se acertam no piloto.
- **O gráfico para na faixa em que a pessoa esteve** (`eixoDoGrafico`): faixas piores que ela nunca atingiu não são desenhadas, para não
  assustar. A nota máxima continua escrita ("7 de 27"). Se a nota subir, o gráfico cresce junto.
- **Sem evolução no PAR-Q+:** é triagem de segurança para exercício, não algo que "melhora".
- **Gráfico por faixa** (Nórdico, SBST, IPAQ): a nota sozinha não decide a faixa (ou não há nota), então o eixo é a posição da faixa.
  Nos demais, o eixo é a nota e as faixas aparecem como fundo colorido; nome da faixa só dentro dela, fora da linha e dos pontos.
- **O que o profissional recebe não muda.** A evolução fica em `MapaCliente.evolucoes`, fora de `resultados`: o resumo compartilhado copia
  `resultados` inteiro e o histórico não vai junto (há teste para isso). Os três cartões do mapa e a digital do MyID também não mudam.
- **Sem mudança no banco:** o histórico já é guardado (cada resposta é uma linha em `questionarios_clinicos`) e o hook já lia todas as linhas.
- **Subtítulo da folha:** o nome oficial do ISI ("Índice de Gravidade de Insônia") vira "Como está o seu sono" para o cliente. O nome oficial
  continua em outras telas (lista de questionários e cartão do profissional); trocar lá é decisão do Rafael.
- Código: `src/lib/evolucaoQuestionario.ts` (regras e textos), `src/lib/graficoEvolucao.ts` (posições do gráfico),
  `src/components/paciente/ResultadosDoMapa.tsx` e `EvolucaoQuestionario.tsx` (tela).

### "Seu próximo passo" do Início passa a indicar o questionário do mapa (decisão do Rafael, 22/12/2026)

Antes, depois dos quatro primeiros passos o cartão do topo nunca falava dos questionários: ia para o diário ou "Você está em dia!"
enquanto o mapa ainda tinha questionários esperando, e o Início nem conhecia o PHQ-9. Tela de exemplo aprovada pelo Rafael; as quatro
decisões abaixo foram aprovadas como recomendadas.

- **Ordem do cartão** (o primeiro item que valer): cadastro → MyID → histórico clínico → contar a história → consulta em menos de 24 h →
  **próximo questionário do mapa** → diário de hoje → atualizar o MyID (após 1 mês) → check-in da semana → **refazer um questionário** →
  "Você está em dia!". O fluxo de entrada não muda; o questionário só entra depois dos quatro primeiros passos.
- **Mesma fila do mapa** (`src/lib/proximoPassoQuestionario.ts`): usa `instrumentosRecomendados` + `dividirFunil`, com o PHQ-4 abrindo o
  PHQ-9. O cartão mostra só o primeiro da fila ("Falta 1 / Faltam 3 no seu mapa"). Vale para gratuitos e premium.
- **"Responder" abre o questionário direto**: `/paciente/mapa?responder=<id>` (`caminhoParaResponder`). A seção de questionários do mapa
  abre o questionário se ele estiver entre os que o MyID indica (também vale para "Refazer"); nome inventado ou não indicado é ignorado,
  e o parâmetro é limpo do endereço.
- **"Agora não"** (`src/lib/adiamentoDoCartao.ts`): esconde por 7 dias, só neste aparelho (localStorage por cliente, sem banco). O
  cartão de questionário e o de refazer têm prazos separados. Sem armazenamento no aparelho, vale só com a tela aberta.
- **Refazer no Início**: só depois do prazo já aprovado (4 semanas; 3 meses para qualidade de vida, Nórdico e IPAQ) e só se a última faixa
  não era a melhor (`ehMelhorFaixa`). Fica por último na fila, só na tela (nada no WhatsApp). O PAR-Q+ nunca entra. Se houver vários
  vencidos, vem o que espera há mais tempo, e só entre os que o mapa ainda recomenda.
- **Frases novas** (`TEXTO_DO_QUESTIONARIO`), aprovadas: o título convida e o apoio diz do que se trata ("Entenda melhor o seu sono" /
  "Perguntas sobre como você tem dormido."). Também substituem os textos antigos nos cartões do mapa, na lista "Seus primeiros passos"
  ("Próximo: ISI — Entenda melhor o seu sono") e saíram os "Seu MyID indicou sono prejudicado…" (`MOTIVO_RECOMENDACAO` foi removido).
  O nome oficial do questionário continua dentro do próprio questionário. O número de perguntas só aparece quando é fixo (o PHQ-9 e o
  PSFS não mostram, porque têm pergunta condicional ou atividades livres).
- **Não muda:** o que o profissional vê, o que a pessoa compartilha, o banco de dados e o WhatsApp.

### Rascunho do questionário: fechar no meio sem perder as respostas (decisão do Rafael, 22/12/2026)

Antes, fechar um questionário com respostas marcadas mostrava "vão se perder" e apagava tudo. Tela de exemplo aprovada pelo Rafael
("Como está", com as cinco recomendações).

- **Onde fica:** só neste aparelho (`localStorage`, `src/lib/rascunhoQuestionario.ts`), uma chave por conta e por questionário.
  Nada vai para o banco de dados, o profissional não vê rascunho, nada muda no WhatsApp. Apaga quando a pessoa envia, em "Começar de
  novo", ao vencer o prazo, ao sair da conta e ao excluir a conta.
- **Prazo:** 3 dias (`DIAS_DE_VALIDADE_DO_RASCUNHO`). As perguntas falam das últimas 2 semanas ou do último mês, então respostas mais
  velhas já não mostram como a pessoa está. Vencido, some sozinho e o cartão volta a "Responder". Só abrir e fechar não renova o prazo.
- **Guarda sozinho a cada resposta** e mostra "Guardado neste aparelho". Vale para todos os questionários, inclusive o PSFS (as
  atividades escritas). O rascunho guarda também a pergunta extra do PHQ-9. O que não existe mais no questionário (pergunta ou opção
  fora da lista) é ignorado ao ler.
- **Fechar:** não pergunta nada, guarda e mostra "Respostas guardadas. Você continua de onde parou." Se o aparelho não deixar guardar
  (janela privada, dados bloqueados), vale o aviso antigo "Sair do questionário? Suas respostas vão se perder", com "Continuar
  respondendo" e "Sair e perder as respostas".
- **Voltar:** abre na primeira pergunta sem resposta (na conferência final, se já respondeu tudo), com "Continuando de onde você
  parou." e "Começar de novo".
- **Cartões:** o do Início e o da lista do mapa passam a dizer "Continuar" e "Você parou na pergunta 4 de 7" (no PSFS, "suas
  atividades estão guardadas"; se só falta enviar, "falta só enviar"). Na lista "Respondidos", "Refazer" vira "Continuar" quando há
  rascunho. O link do Início (`?responder=`) também continua do rascunho.
- **PHQ-9, pergunta 9 (segurança):** o acolhimento (mesma tela e mesmo texto já aprovados) agora aparece **na hora em que a pessoa
  responde a pergunta 9 com qualquer resposta acima de "Nenhuma vez"**, e não só depois de enviar, porque com rascunho é mais comum
  parar no meio. Mostra uma vez por resposta (trocar para outro valor acima de zero mostra de novo). Ao enviar, a resposta é gravada
  como antes e a pessoa vai direto ao resultado, sem ver o acolhimento outra vez.

### Histórico do cliente: origem no aviso do profissional e história de quem ainda não tem profissional (decisão do Rafael, 23/12/2026)

Desenho aprovado pelo Rafael antes de construir. O fluxo de entrada (MyID, histórico clínico, contar o caso) não muda.

- **Cadastro compartilhado:** as colunas `condicoes_preexistentes`, `medicamentos_uso` e `alergias` de `pacientes` também são digitadas
  pela equipe e preenchidas no cadastro do cliente. O formulário "Histórico Clínico Estratégico" só troca o resumo nelas quando a
  coluna está vazia ou ainda guarda o resumo que o próprio formulário escreveu antes (`src/lib/historico/resumoDoCadastro.ts`). Se o
  cliente esvazia um bloco, o resumo antigo dele sai do cadastro, desde que ninguém tenha mexido. O texto da equipe nunca é trocado.
  O histórico completo do cliente continua inteiro em `historico_clinico`. O que já estava gravado não foi alterado.
- **Aviso "Checar antes de iniciar"** (`SafetyBanner`): lê o formulário do cliente e o cadastro e mostra os dois lado a lado. A
  linha que vem do cliente leva a etiqueta "do cliente · não confirmado" e o aviso no rodapé pede para perguntar antes de prescrever.
  Texto só do cadastro aparece como antes. Se cadastro e formulário dizem o mesmo, sai uma linha só, com a etiqueta.
- **"Contar minha história" sem profissional vinculado** (função `historia-paciente`): antes dava erro, porque o registro da avaliação
  e o aviso exigem um profissional, e nada era guardado além do rascunho. Agora o relato fica guardado em
  `eventos_clinicos_anatomicos` sem profissional (`terapeuta_id` nulo, `visivel_paciente` falso), sem chamar a IA, sem registro de
  avaliação e sem aviso. Quando o cliente se conecta a um profissional, o gatilho `trg_herdar_eventos_anatomicos` entrega o relato a ele
  e ele entra na fila de revisão do Avatar, como já ocorre com o histórico clínico. O aviso "Nova história contada" e a leitura da IA da
  avaliação inicial só acontecem quando há profissional (se o cliente reenviar depois de conectado, rodam normalmente). O cliente vê
  "História guardada". Quem já tem profissional não muda. Rascunho nunca enviado não vira relato sozinho.
- **Botão e texto de baixo de "Conte o que está acontecendo"** (`PacienteHistoria`; desenho aprovado pelo Rafael em 23/12/2026): quem
  não tem profissional vê "Salvar minha história" e "Guardamos sua história. Quando você tiver um profissional, ele revisa antes da
  consulta."; com menos de 2 campos, "Preencha pelo menos 2 campos para salvar." Quem tem profissional vê o mesmo de antes ("Enviar
  para meu profissional" e o aviso de notificação). É o mesmo critério que o Histórico Clínico já usava (`terapeuta_id` do cadastro,
  lido ao abrir a tela). O que é enviado e guardado não muda.

### Exames e testes: o cliente só vê o que o profissional confirmou (decisão do Rafael, 27/12/2026)

Desenho aprovado pelo Rafael antes de construir. O fluxo de entrada (MyID, histórico clínico, contar o caso) e as regras de free e
premium não mudam.

- **Regra nova do portal:** um exame ou teste registrado pelo profissional **não aparece mais sozinho** na página "Exames" do cliente.
  O profissional revisa linha por linha, escolhe o que vai para o **laudo do cliente** e o que vai para o **histórico clínico**, e a
  página mostra só as linhas confirmadas para o laudo. A trava mora no banco (função `exames_liberados_do_cliente`), não só na tela.
- Os exames que o profissional **já tinha liberado inteiros** antes continuam visíveis como estavam, até ele revisar.
- A página "Exames" sempre traz a frase "Os exames aparecem aqui depois que o seu profissional confirmar o resultado.".
- O passo "Exames presenciais" do Início fica feito com exame liberado inteiro ou resultado confirmado.
- Os planos de IA e a triagem de segurança continuam lendo o resultado inteiro.
- Detalhes, telas e onde está no código: `docs/exames-e-testes.md`.
